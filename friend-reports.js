'use strict';
(() => {
  const base=typeof FLOWER_PUBLIC_CORRECTIONS_URL==='string' && /^https:\/\//.test(FLOWER_PUBLIC_CORRECTIONS_URL)
    ? FLOWER_PUBLIC_CORRECTIONS_URL.replace(/\/+$/,'') : '';
  const endpoint=base+'/reports';
  const search=$('report-search'),selected=new Set();
  const status=$('report-status'),submit=$('report-submit');
  let submitting=false, queue=[], reviewKey='', reviewing=false, queueEpoch=0;
  async function request(path, body, key=''){
    if(!base)throw Error('回報服務尚未設定，請聯絡管理員。');
    const response=await fetch(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{'X-Report-Admin-Key':key}:{})},
      body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    let data;try{data=await response.json();}catch{throw Error('回報服務尚未回應，請稍後重試。');}
    if(!response.ok)throw Error(data.error||'回報服務暫時無法使用。');
    return data;
  }
  const picker=createAccountPicker('report-account',()=>refreshSelection());
  const missingFor=(name,accounts)=>accounts.some(account=>!flowers.get(name)?.owners.has(account));
  function refreshSelection() {
    const accounts=picker.names(),valid=Boolean(accounts.length);
    if(!valid&&!submitting)selected.clear();
    for(const name of selected)if(!flowers.has(name)||(valid&&!missingFor(name,accounts)))selected.delete(name);
    const term=key(search.value);
    const candidates=valid && term ? [...flowers.keys()].filter(name=>flowerMatches(name,term)&&
      missingFor(name,accounts)&&!selected.has(name)).slice(0,18) : [];
    const list=$('report-search-results');list.replaceChildren();
    if(valid && term && !candidates.length)list.append(make('p','沒有符合且尚有帳號未擁有的花種。','friend-update-help'));
    for(const name of candidates){
      const missing=accounts.filter(account=>!flowers.get(name).owners.has(account)).length;
      const button=make('button',name+(accounts.length>1?'（'+missing+' 個帳號）':''),'report-flower-choice');button.type='button';button.disabled=selected.size>=20||submitting;
      button.onclick=()=>{if(selected.size<20){selected.add(name);search.value='';refreshSelection();search.focus();}};list.append(button);
    }
    $('report-selected-count').textContent=selected.size+' / 20';
    $('report-selected').replaceChildren();
    for(const name of selected){
      const chip=make('button',name+' ×');chip.type='button';chip.disabled=submitting;
      chip.setAttribute('aria-label','移除 '+name);
      chip.onclick=()=>{selected.delete(name);refreshSelection();};$('report-selected').append(chip);
    }
    if(!selected.size)$('report-selected').append(make('p','尚未選擇花種。','friend-update-help'));
    submit.disabled=!base||!valid||!selected.size||submitting;
    submit.textContent=accounts.length>1?'送出 '+accounts.length+' 個帳號的回報':'送出回報';
    search.disabled=!valid||submitting;
  }
  search.oninput=refreshSelection;
  $('report-open').onclick=()=>{show('report');picker.render();refreshSelection();if(!base)status.textContent='回報服務尚未設定。';window.scrollTo({top:0,behavior:'smooth'});};
  submit.onclick=async()=>{
    if(submit.disabled)return;
    const accounts=picker.names(),names=[...selected];let done=0,pending=0,owned=0;
    submitting=true;picker.setDisabled(true);refreshSelection();status.textContent='正在送出回報…';
    // The existing backend continues to accept one account per request.
    // Keep unsent accounts and selected flowers if a later request fails.
    try{
      picker.remember(accounts);
      for(const friend of accounts){
        const result=await request('',{version:1,friend,flowers:names});
        if(!Number.isInteger(result.pending)||!Number.isInteger(result.owned))throw Error('無法確認回報結果，請稍後重試。');
        pending+=result.pending;owned+=result.owned;done++;
        picker.remove(friend);
        status.textContent='已完成 '+done+' / '+accounts.length+' 個帳號…';
      }
      status.textContent='已送出 '+done+' 個帳號，'+pending+' 筆待審核'+(owned?'、'+owned+' 筆已擁有':'')+'。';
      selected.clear();search.value='';
    }catch(error){
      status.textContent=(done?'已送出 '+done+' 個帳號，未送出的帳號已保留。 ':'')+(error.message||'回報失敗，請稍後再試。');
    }
    finally{submitting=false;picker.setDisabled(false);refreshSelection();}
  };
  const queueStatus=$('report-queue-status');
  function validReport(row){return friends.includes(row.friend)&&flowers.has(canonical(row.flower));}
  function renderQueue(){
    $('report-count').textContent=queue.length?'（'+queue.length+'）':'';
    $('report-queue-actions').hidden=!queue.length;
    $('report-queue-items').replaceChildren(...queue.map(row=>{
      const item=make('label',undefined,'report-queue-row');
      const check=make('input');check.type='checkbox';check.value=row.id;check.checked=true;check.disabled=reviewing;
      const name=make('span',row.friend+' — '+row.flower);
      const detail=make('small',!validReport(row)?'好友或花名已不存在（請略過或手動修正）':
        flowers.get(canonical(row.flower))?.owners.has(row.friend)?'已擁有，通過時會自動跳過':'待更新');
      name.append(detail);item.append(check,name);return item;
    }));
  }
  function picked(){const ids=new Set([...$('report-queue-items').querySelectorAll('input:checked')].map(x=>x.value));return queue.filter(row=>ids.has(row.id));}
  function busy(value){
    reviewing=value;for(const id of ['report-load','report-select-all','report-approve','report-dismiss','report-admin-key'])$(id).disabled=value;
    for(const input of $('report-queue-items').querySelectorAll('input'))input.disabled=value;
  }
  async function loadQueue(){
    if(!adminToken||reviewing)return;
    const candidate=$('report-admin-key').value.trim()||reviewKey;
    if(!candidate){queueStatus.textContent='請輸入回報審核碼。';return;}
    const epoch=queueEpoch;busy(true);queueStatus.textContent='正在讀取…';
    try{
      const data=await request('/review',{version:1,action:'list'},candidate);
      if(!adminToken||epoch!==queueEpoch)return;
      if(!Array.isArray(data.reports))throw Error('回報資料格式異常。');
      reviewKey=candidate;$('report-admin-key').value='';queue=data.reports;renderQueue();
      queueStatus.textContent=queue.length?'已載入 '+queue.length+' 筆待審核回報。':'目前沒有待審核回報。';
    }catch(error){if(epoch===queueEpoch){queueStatus.textContent=error.message;}}
    finally{if(epoch===queueEpoch)busy(false);}
  }
  $('report-load').onclick=loadQueue;
  $('report-select-all').onclick=()=>{
    const checks=[...$('report-queue-items').querySelectorAll('input')];
    const next=checks.some(x=>!x.checked);checks.forEach(x=>x.checked=next);
  };
  async function review(approve){
    if(!adminToken||reviewing||!reviewKey)return;
    const entries=picked();
    if(!entries.length){queueStatus.textContent='請先勾選回報。';return;}
    if(approve&&entries.some(row=>!validReport(row))){queueStatus.textContent='所選回報含不存在的好友或花名，請取消勾選。';return;}
    if(!approve&&!confirm('確定略過所選的 '+entries.length+' 筆回報？'))return;
    const epoch=queueEpoch;busy(true);queueStatus.textContent='處理中…';
    let committed=false;
    try{
      let count=0;
      if(approve){
        const records=combinedRecords(entries.map(row=>({friend:row.friend,flower:canonical(row.flower)})))
          .filter(row=>!flowers.get(row.flower)?.owners.has(row.friend));
        if(records.length){await publishRecords(records);committed=true;count=records.length;try{saveRecords(records);}catch{}load();}
      }
      if(!adminToken||epoch!==queueEpoch)return;
      await request('/review',{version:1,action:approve?'approve':'dismiss',ids:entries.map(row=>row.id)},reviewKey);
      if(epoch!==queueEpoch)return;
      const done=new Set(entries.map(row=>row.id));queue=queue.filter(row=>!done.has(row.id));renderQueue();
      queueStatus.textContent=approve?'已通過 '+entries.length+' 筆回報，新增 '+count+' 筆持有紀錄。':'已略過 '+entries.length+' 筆回報。';
    }catch(error){if(epoch===queueEpoch)queueStatus.textContent=(committed?'好友花冊已儲存，回報狀態尚未同步；可重試，已擁有的花會自動跳過。 ':'')+error.message;}
    finally{if(epoch===queueEpoch)busy(false);}
  }
  $('report-approve').onclick=()=>review(true);
  $('report-dismiss').onclick=()=>review(false);
  document.addEventListener('flower-collection-updated',refreshSelection);
  document.addEventListener('flower-admin-updated',()=>{
    if(!adminToken){queueEpoch++;reviewKey='';queue=[];$('report-admin-key').value='';queueStatus.textContent='';busy(false);renderQueue();}
  });
  $('copy-report-link').onclick=async()=>{
    const url=new URL(location.href);url.searchParams.set('report','1');url.hash='';
    try{await navigator.clipboard.writeText(url.href);queueStatus.textContent='已複製好友回報連結。';}
    catch{queueStatus.textContent='好友回報網址：'+url.href;}
  };
  picker.render();refreshSelection();renderQueue();
  if(new URLSearchParams(location.search).get('report')==='1')$('report-open').click();
})();
