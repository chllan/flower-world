'use strict';
(() => {
  const base=typeof FLOWER_PUBLIC_CORRECTIONS_URL==='string' && /^https:\/\//.test(FLOWER_PUBLIC_CORRECTIONS_URL)
    ? FLOWER_PUBLIC_CORRECTIONS_URL.replace(/\/+$/,'') : '';
  const endpoint=base+'/reports';
  const search=$('report-search'),selected=new Set();
  const status=$('report-status'),submit=$('report-submit');
  let submitting=false, queue=[], reviewKey='', reviewing=false, queueEpoch=0;
  let pendingTotal=null, pendingEpoch=0, pendingLastCheck=0, reviewAfterLogin=false;
  const alertButton=$('report-alert');
  function renderPending(failed=false){
    $('report-count').textContent=(pendingTotal??queue.length)?'（'+(pendingTotal??queue.length)+'）':'';
    alertButton.hidden=!failed&&!(pendingTotal>0);
    alertButton.dataset.state=failed?'error':'pending';
    $('report-alert-text').textContent=failed?'暫時無法確認待審核回報':pendingTotal>0?'有 '+pendingTotal.toLocaleString('zh-TW')+' 筆待審核回報':'';
    $('report-alert-action').textContent=failed?'重新確認':'前往審核 ›';
  }
  async function refreshPending(force=false){
    if(!base)return;
    if(!force&&Date.now()-pendingLastCheck<10000)return;
    pendingLastCheck=Date.now();
    const epoch=++pendingEpoch;
    try{
      const response=await fetch(endpoint+'/status',{method:'GET',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
      if(!response.ok)throw Error('status');
      const data=await response.json();
      if(data.version!==1||!Number.isSafeInteger(data.pending)||data.pending<0)throw Error('invalid status');
      if(epoch!==pendingEpoch)return;
      pendingTotal=data.pending;renderPending();
    }catch{
      if(epoch!==pendingEpoch)return;
      pendingTotal=null;renderPending(true);
    }
  }
  function openReview(){
    show('editor');
    const panel=$('report-queue');
    panel.open=true;
    panel.scrollIntoView({block:'start',behavior:'smooth'});
  }
  alertButton.onclick=()=>{
    if(alertButton.dataset.state==='error'){refreshPending(true);return;}
    if(adminToken){openReview();return;}
    reviewAfterLogin=true;
    $('admin-open').click();
  };
  $('admin-panel').addEventListener('close',()=>{if(!adminToken)reviewAfterLogin=false;});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPending(true);});
  window.addEventListener('focus',()=>refreshPending());
  setInterval(()=>{if(!document.hidden)refreshPending();},60000);
  async function request(path, body, key='', target=endpoint){
    if(!base)throw Error(target===endpoint?'回報服務尚未設定，請聯絡管理員。':'花冊更新服務尚未設定，請聯絡管理員。');
    const response=await fetch(target+path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{'X-Report-Admin-Key':key}:{})},
      body:JSON.stringify(body),signal:AbortSignal.timeout(target===endpoint?20000:75000)});
    let data;try{data=await response.json();}catch{throw Error(target===endpoint?'回報服務尚未回應，請稍後重試。':'花冊更新服務尚未回應，請稍後重試。');}
    if(!response.ok)throw Error(data.error||(target===endpoint?'回報服務暫時無法使用。':'花冊更新服務暫時無法使用。'));
    return data;
  }
  const picker=createAccountPicker('report-account',()=>refreshSelection());
  const missingFor=(name,accounts)=>accounts.some(account=>!flowers.get(name)?.owners.has(account));
  function renderQuickFlowers(accounts){
    const lists=reportQuickFlowerLists(),valid=accounts.length>0;
    const allCount=lists.featured.length+lists.recent.length;
    let shown=0;
    for(const group of ['featured','new']){
      const names=(group==='featured'?lists.featured:lists.recent)
        .filter(name=>!valid||missingFor(name,accounts));
      const box=$('report-quick-'+group),list=$('report-quick-'+group+'-list');
      box.hidden=!names.length;shown+=names.length;
      list.replaceChildren(...names.map(name=>{
        const chosen=selected.has(name);
        const missing=valid?accounts.filter(account=>!flowers.get(name).owners.has(account)).length:0;
        const button=make('button',(chosen?'✓ ':'')+name+(accounts.length>1?'（'+missing+'）':''),'report-quick-choice');
        button.type='button';button.setAttribute('aria-pressed',String(chosen));
        button.disabled=!valid||submitting||(!chosen&&selected.size>=20);
        button.onclick=()=>{
          if(button.disabled)return;
          if(chosen)selected.delete(name);else if(selected.size<20)selected.add(name);
          refreshSelection();
        };
        return button;
      }));
    }
    $('report-quick').hidden=!allCount;
    $('report-quick-status').textContent=!allCount?'':!valid?'選好遊戲帳號即可勾選。':!shown?'已選帳號皆擁有這些近期花種。':'點選花名即可加入更新。';
  }
  function refreshSelection() {
    const accounts=picker.names(),valid=Boolean(accounts.length);
    if(!valid&&!submitting)selected.clear();
    for(const name of selected)if(!flowers.has(name)||(valid&&!missingFor(name,accounts)))selected.delete(name);
    renderQuickFlowers(accounts);
    const term=key(search.value);
    const candidates=valid && term ? [...flowers.keys()].filter(name=>flowerMatches(name,term)&&
      missingFor(name,accounts)&&!selected.has(name)).slice(0,18) : [];
    const list=$('report-search-results');list.replaceChildren();
    if(valid && term && !candidates.length)list.append(make('p','沒有符合且尚有帳號未擁有的花種。','friend-update-help'));
    for(const name of candidates){
      const missing=accounts.filter(account=>!flowers.get(name).owners.has(account)).length;
      const button=make('button',name+(accounts.length>1?'（'+missing+' 個帳號）':''),'report-flower-choice');button.type='button';button.disabled=selected.size>=20||submitting;
      button.onclick=()=>{if(!button.disabled&&selected.size<20){selected.add(name);refreshSelection();}};list.append(button);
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
    submit.textContent=accounts.length>1?'確認更新 '+accounts.length+' 個帳號':'確認更新';
    search.disabled=!valid||submitting;
    $('report-search-clear').disabled=!search.value||submitting;
  }
  search.oninput=refreshSelection;
  $('report-search-clear').onclick=()=>{
    if(submitting)return;
    search.value='';
    refreshSelection();
    if(!search.disabled)search.focus();
  };
  $('report-open').onclick=()=>{show('report');picker.render();refreshSelection();if(!base)status.textContent='花冊更新服務尚未設定。';window.scrollTo({top:0,behavior:'smooth'});};
  submit.onclick=async()=>{
    if(submit.disabled)return;
    const accounts=picker.names(),names=[...selected];
    if(accounts.length>10||accounts.length*names.length>120){
      status.textContent='每次最多 10 個帳號、120 筆新增組合，請分次更新。';return;
    }
    submitting=true;picker.setDisabled(true);refreshSelection();status.textContent='正在更新花冊…';
    try{
      const result=await request('',{version:1,accounts,flowers:names},'',base+'/updates');
      if(result.version!==1||!Number.isSafeInteger(result.added)||result.added<0||
         !Number.isSafeInteger(result.owned)||result.owned<0||!Array.isArray(result.records)||
         result.records.length!==result.added+result.owned)throw Error('無法確認更新結果，請稍後重試。');
      applyConfirmedPublicRecords(result.records,result.history||[]);
      selected.clear();search.value='';
      for(const account of accounts)picker.remove(account);
      status.textContent='已更新 '+accounts.length+' 個帳號，新增 '+result.added+' 筆花種'+(result.owned?'、'+result.owned+' 筆原本已擁有':'')+'。';
    }catch(error){
      status.textContent=(error.message||'更新失敗，請稍後再試。')+' 已選帳號與花種會保留。';
    }
    finally{submitting=false;picker.setDisabled(false);refreshSelection();}
  };
  const queueStatus=$('report-queue-status');
  const keyInput=$('report-admin-key'), keyText=$('report-key-text'), keyShortcut=$('report-key-shortcut'), shortcutLabel=$('report-shortcut-label');
  function setReportShortcut(enabled){
    shortcutLabel.hidden=!enabled;
    $('report-password-label').hidden=enabled;
    keyShortcut.setAttribute('aria-expanded',String(enabled));
    keyShortcut.textContent=enabled?'改用密碼欄位':'使用替代文字';
    keyText.value='';keyInput.value='';
  }
  keyShortcut.onclick=()=>{
    if(reviewing)return;
    const enabled=shortcutLabel.hidden;
    setReportShortcut(enabled);
    (enabled?keyText:keyInput).focus();
  };
  function validReport(row){return friends.includes(row.friend)&&flowers.has(canonical(row.flower));}
  function renderQueue(){
    $('report-count').textContent=(pendingTotal??queue.length)?'（'+(pendingTotal??queue.length)+'）':'';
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
    reviewing=value;for(const id of ['report-load','report-select-all','report-approve','report-dismiss','report-admin-key','report-key-text','report-key-shortcut'])$(id).disabled=value;
    for(const input of $('report-queue-items').querySelectorAll('input'))input.disabled=value;
  }
  async function loadQueue(){
    if(!adminToken||reviewing)return;
    const candidate=(shortcutLabel.hidden?keyInput:keyText).value.trim()||reviewKey;
    if(!candidate){queueStatus.textContent='請輸入回報審核碼。';return;}
    const epoch=queueEpoch;setReportShortcut(false);busy(true);queueStatus.textContent='正在讀取…';
    try{
      const data=await request('/review',{version:1,action:'list'},candidate);
      if(!adminToken||epoch!==queueEpoch)return;
      if(!Array.isArray(data.reports))throw Error('回報資料格式異常。');
      reviewKey=candidate;queue=data.reports;renderQueue();refreshPending(true);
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
      const done=new Set(entries.map(row=>row.id));queue=queue.filter(row=>!done.has(row.id));renderQueue();refreshPending(true);
      queueStatus.textContent=approve?'已通過 '+entries.length+' 筆回報，新增 '+count+' 筆持有紀錄。':'已略過 '+entries.length+' 筆回報。';
    }catch(error){if(epoch===queueEpoch)queueStatus.textContent=(committed?'好友花冊已儲存，回報狀態尚未同步；可重試，已擁有的花會自動跳過。 ':'')+error.message;}
    finally{if(epoch===queueEpoch)busy(false);}
  }
  $('report-approve').onclick=()=>review(true);
  $('report-dismiss').onclick=()=>review(false);
  document.addEventListener('flower-collection-updated',refreshSelection);
  document.addEventListener('flower-admin-updated',()=>{
    if(!adminToken){queueEpoch++;reviewKey='';queue=[];reviewAfterLogin=false;setReportShortcut(false);queueStatus.textContent='';busy(false);renderQueue();}
    else if(reviewAfterLogin){reviewAfterLogin=false;setTimeout(openReview,0);}
    refreshPending(true);
  });
  $('copy-report-link').onclick=async()=>{
    const url=new URL(location.href);url.searchParams.set('report','1');url.hash='';
    try{await navigator.clipboard.writeText(url.href);queueStatus.textContent='已複製好友更新連結。';}
    catch{queueStatus.textContent='好友更新網址：'+url.href;}
  };
  picker.render();refreshSelection();renderQueue();refreshPending(true);
  if(new URLSearchParams(location.search).get('report')==='1')$('report-open').click();
})();
