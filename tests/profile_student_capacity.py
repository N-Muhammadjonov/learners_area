"""Optional, local-only diagnostics for the unchanged disposable capacity workload."""
import asyncio
import json
from time import perf_counter, process_time
from unittest.mock import patch

from load_simulation import LOCAL_DATABASE, LoadOptions, native_database, run_workload


def distribution(samples):
    values = sorted(samples)
    if not values:
        return {'samples': 0}
    return {'samples': len(values), 'p95_ms': round(values[int(.95*(len(values)-1))]*1000, 2),
            'max_ms': round(values[-1]*1000, 2)}


async def profile():
    async with native_database(LOCAL_DATABASE) as conn:
        from app import db
        from app.request_lifecycle import RequestBudget

        waits, sql, leases, lag = [], [], [], []
        initialize = db.initialize_connection
        wait_for_slot = RequestBudget._wait_for_ordinary_slot

        async def instrument(connection):
            await initialize(connection)
            # Do not retain statements, arguments, request data or credentials.
            connection.add_query_logger(lambda record: sql.append(record.elapsed))

        async def measure_slot(budget, state):
            started = perf_counter()
            try:
                return await wait_for_slot(budget, state)
            finally:
                waits.append(perf_counter()-started)

        async def sample_loop():
            while True:
                start = perf_counter()
                await asyncio.sleep(.02)
                lag.append(max(0, perf_counter()-start-.02))

        with patch.object(db, 'initialize_connection', instrument):
            pool = await db.pool()
        observe = pool._observe_acquire

        def measure_acquire(seconds):
            leases.append(seconds)
            observe(seconds)

        sampler = asyncio.create_task(sample_loop())
        start_cpu = process_time()
        try:
            with patch.object(pool, '_observe_acquire', measure_acquire), \
                    patch.object(RequestBudget, '_wait_for_ordinary_slot', measure_slot):
                report = await run_workload(conn, LoadOptions(), pool)
        finally:
            sampler.cancel()
            await asyncio.gather(sampler, return_exceptions=True)
            print(json.dumps({'process_cpu_seconds': round(process_time()-start_cpu, 2),
                              'admission': distribution(waits), 'pool': distribution(leases),
                              'sql_round_trip': distribution(sql), 'loop_lag': distribution(lag)}))
        print(json.dumps(report, indent=2))


if __name__ == '__main__':
    asyncio.run(profile())
