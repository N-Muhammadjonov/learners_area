import {seasonPanel} from '../shell/seasons.js';
import {el} from './kit.js';
import {academyToday} from './academy-today.js';
import {managementWorkspace} from './management-workspace.js';
export {managementAreas} from './management-areas.js';

export async function mount(ctx){
 const {root,signal,session,dict,navigate,url}=ctx;
 const role=session?.user?.role;
 if(!['teacher','admin','owner'].includes(role)){void navigate('/app',{replace:true});return;}
 const view=url?.searchParams?.get('view');
 if(view==='coins'){
  if(role!=='owner'){void navigate('/app/management',{replace:true});return;}
  const [{showCoinFeature},{loadStyles}]=await Promise.all([
   import('../study-plan/coin-market.js'),import('../study-plan/view.js')]);
  if(signal?.aborted)return;
  loadStyles();
  const host=el('section',{'data-management-coin-gifts':'',class:'mx-auto flex w-full max-w-6xl flex-col gap-4'});
  const back=el('a',{href:'/app/management',class:'btn-secondary self-start'},dict.common.back);
  const panel=el('div',{class:'coin-market-panel'});
  host.append(back,panel);root.append(host);
  await showCoinFeature(ctx,'manage',panel);
  return;
 }

 if(['mocks','mock-create','mock-grading'].includes(view)){
  if(!['teacher','owner'].includes(role)&&(role!=='admin'||view==='mock-grading')){void navigate('/app/management',{replace:true});return;}
  const entry=view==='mocks'?await import('./mock-management.js'):
    view==='mock-create'?await import('./mock-create.js'):await import('./mock-grading.js');
  if(signal?.aborted)return;
  await (view==='mock-grading'?entry.mockGradingMount:view==='mock-create'?entry.mockCreateMount:entry.mount)(ctx);
  return;
 }
 const host=el('div',{'data-management-hub':''});
 if(session.academyEnabled===true)host.append(await academyToday(ctx));
 if(signal.aborted)return;
 if(role==='owner')host.append(el('details',{class:'mw-setting',id:'management-season'},
  el('summary',{},ctx.locale==='uz'?'Fasl bezaklari':'Seasonal decorations'),seasonPanel(ctx)));
 root.append(managementWorkspace(ctx,host));
}
