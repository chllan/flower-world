'use strict';
(() => {
  const page=$('history-page');
  if(!page)return;
  const friendSearch=$('history-friend-search'),flowerSearch=$('history-flower-search');
  const list=$('history-results'),status=$('history-status'),more=$('history-more'),refresh=$('history-refresh');
  const ranges=[...page.querySelectorAll('[data-history-range]')];
  let days=7,limit=40,refreshing=false,refreshError='';
  const localDay=time=>Math.floor((time+8*3600000)/86400000);
  const dateFormatter=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
  const timeFormatter=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function matchingEntries(entries,now=Date.now()){
    const firstDay=localDay(now)-days+1,friend=key(friendSearch.value),flower=key(flowerSearch.value);
    return normalizeUpdateHistory(entries,now).filter(row=>localDay(row.at)>=firstDay&&localDay(row.at)<=localDay(now)&&
      (!friend||key(row.friend).includes(friend))&&(!flower||row.flowers.some(name=>key(name).includes(flower))));
  }
  function render(){
    if(view!=='history')return;
    const now=Date.now(),entries=matchingEntries(sharedData.updateHistory||[],now);
    for(const btn of ranges)btn.setAttribute('aria-pressed',String(Number(btn.dataset.historyRange)===days));
    if(refreshError)status.textContent=refreshError;
    else if(!entries.length)status.textContent=(sharedData.updateHistory||[]).length?'沒有符合條件的更新紀錄。':'目前還沒有更新紀錄；新紀錄會從功能啟用後開始累積。';
    else status.textContent=entries.length.toLocaleString('zh-TW')+' 筆更新紀錄';
    list.replaceChildren();
    let lastDay=null,group;
    for(const row of entries.slice(0,limit)){
      const day=localDay(row.at);
      if(day!==lastDay){
        lastDay=day;
        group=make('section',undefined,'history-day');
        const label=day===localDay(now)?'今天':day===localDay(now)-1?'昨天':dateFormatter.format(row.at);
        group.append(make('h3',label,'history-day-title'));
        list.append(group);
      }
      const card=make('article',undefined,'history-entry');
      const head=make('div',undefined,'history-entry-head');
      const name=make('strong',row.friend,'history-entry-name');
      const time=make('time',timeFormatter.format(row.at),'history-entry-time');
      time.dateTime=new Date(row.at).toISOString();
      head.append(name,time);
      const detail=make('div','新增 '+row.flowers.length+' 種'+(row.source==='admin'?' · 管理員更新':''),'history-entry-detail');
      const chips=make('div',undefined,'history-flower-list');
      for(const flower of row.flowers)chips.append(make('span',flower,'history-flower'));
      card.append(head,detail,chips);group.append(card);
    }
    more.hidden=entries.length<=limit;
  }
  function reset(){limit=40;render();}
  async function refreshHistory(){
    if(refreshing)return;
    refreshing=true;refresh.disabled=true;refreshError='';
    refresh.textContent='更新中…';
    try{
      await refreshShared();
      if($('shared-status').textContent.includes('暫時無法'))refreshError='暫時無法載入最新紀錄，目前顯示已載入的資料。';
    }catch{refreshError='暫時無法載入最新紀錄，目前顯示已載入的資料。';}
    finally{refreshing=false;refresh.disabled=false;refresh.textContent='重新整理';render();}
  }
  friendSearch.oninput=flowerSearch.oninput=reset;
  for(const btn of ranges)btn.onclick=()=>{days=Number(btn.dataset.historyRange);reset();};
  more.onclick=()=>{limit+=40;render();};
  refresh.onclick=refreshHistory;
  const recover=$('history-recover'),recoveryStatus=$('history-recovery-status');
  if(recover)recover.onclick=async()=>{
    if(!adminToken||recover.disabled)return;
    recover.disabled=true;recoveryStatus.textContent='正在比對並合併舊紀錄…';
    try{
      const added=await restoreLostHistory();
      recoveryStatus.textContent=added?'已恢復 '+added+' 筆更新紀錄，好友花冊維持原狀。':'不需補回紀錄：先前的紀錄已存在，或已超過保留期限。';
      reset();
    }catch(error){recoveryStatus.textContent=error.message||'恢復失敗，請稍後重試。';}
    finally{recover.disabled=false;}
  };
  const menu=document.querySelector('[data-view="history"]');
  if(menu)menu.onclick=()=>{show('history');window.scrollTo({top:0,behavior:'auto'});refreshHistory();};
  document.addEventListener('flower-collection-updated',render);
  document.addEventListener('flower-catalog-updated',render);
  render();
})();
