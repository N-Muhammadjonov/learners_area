// UI-only feedback. Completion credit always belongs to the server's plan evidence.
export function completedExercise(key){
 if(typeof window!=='undefined'&&typeof window.CustomEvent==='function')window.dispatchEvent(new window.CustomEvent('la:exercise-complete',{detail:key}));
}
export function confirmedExercise(path,body,data){
 if(!data||data.ok===false||data.error||data.accepted===false)return null;
 const route=path.split('?')[0];
 if(/^\/api\/(?:listening|reading|retention|speaking)\/attempts\/[^/]+\/submit$/.test(route)||
    /^\/api\/(?:writing\/submissions|grammar\/topics)\/[^/]+\/submit$/.test(route)||
    /^\/api\/reading\/articles\/[^/]+\/complete$/.test(route))return route;
 if(route==='/api/reading/general/progress'&&body?.check===true&&Array.isArray(data.result))return route+'/'+body.passageId;
 if(/^\/api\/writing\/exam\/[^/]+\/finalize$/.test(route)&&body?.reason==='submitted')return route;
 if(/^\/api\/writing\/translation\/[^/]+\/answer$/.test(route)&&data.view?.status==='completed')return route;
 if(route==='/api/writing/typing/finish')return route;
 if(/^\/api\/mocks\/attempts\/[^/]+\/sections\/[^/]+\/submit$/.test(route)&&data.finishedAt)return route;
 return null;
}
