if ('serviceWorker' in navigator) {
  const workers=navigator.serviceWorker;
  let controlled=Boolean(workers.controller), updateReady=false, reloading=false, reloadTimer=0, registration=null, observer=null;
  const safeToReload=()=>!document.hidden&&!document.querySelector('dialog[open]')&&!document.body.classList.contains('settings-open')&&!document.querySelector('[data-upload-source]:disabled,[data-meta]:disabled');
  function scheduleReload(){
    if(!updateReady||reloading||reloadTimer||!safeToReload())return;
    // Give a download just handed to the browser, or another dialog opening right
    // away, time to settle before the single update reload starts.
    reloadTimer=setTimeout(()=>{
      reloadTimer=0;
      if(!updateReady||reloading||!safeToReload())return;
      reloading=true;
      location.reload();
    },150);
  }
  function watchSafeState(){
    if(!observer&&document.body){
      observer=new MutationObserver(scheduleReload);
      observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','disabled','class']});
    }
    scheduleReload();
  }
  workers.addEventListener('controllerchange',()=>{
    const nextControlled=Boolean(workers.controller);
    updateReady=controlled&&nextControlled;
    controlled=nextControlled;
    if(updateReady)watchSafeState();
  });
  window.addEventListener('load',async()=>{
    try{
      registration=await workers.register('sw.js',{updateViaCache:'none'});
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden)return;
        scheduleReload();
        registration.update().catch(()=>{});
      });
    }catch{}
  });
}
