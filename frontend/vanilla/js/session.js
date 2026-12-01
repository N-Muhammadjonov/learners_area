import {consumePublicLevelHint} from './public-level-hint.js';
import {api,ApiError} from './api-client.js';
import {ACCOUNT_ROLES,BRANCH_HOME} from './roles.js';
import {consumeLandingPlanIntent,clearLandingPlanIntent} from './plan-entry-intent.js';
/** Presentation redirect only. Never grants private content or stores local roles. */
export async function entryDestination(signal){
 try{const state=await api.request('/api/auth/state',{signal});
 if(state.ok!==true||!ACCOUNT_ROLES.includes(state.role)||!['active','pending','suspended','rejected'].includes(state.accountStatus))throw new ApiError(502,'invalid_response');
 if(state.accountStatus!=='active')return '/pending';
 if(['student','owner'].includes(state.role))void consumePublicLevelHint();
 if(state.role==='guardian'){clearLandingPlanIntent();return '/app/progress';}
 if(state.role==='branch_admin'){clearLandingPlanIntent();return BRANCH_HOME;}
 if(['student','owner'].includes(state.role))return consumeLandingPlanIntent()??'/app';
 clearLandingPlanIntent();return '/app';
 }catch(e){if(e instanceof ApiError&&e.status===401)return '/login';throw e;}
}
export function clearSession(){api.clear();}
