'use strict';
const $ = id => document.getElementById(id);
const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
};
const exact = value => value.normalize('NFC').trim();
const key = value => value.normalize('NFKC').toLowerCase().replace(/[\s·・‧．]/gu, '');
const byName = new Intl.Collator('zh-Hant').compare;
const byFriendName = new Intl.Collator('zh-Hant-TW-u-co-zhuyin', {numeric:true}).compare;
const split = text => text.split(/[\n、，,；;]+/u).map(exact).filter(Boolean);
let friends = [], flowers = new Map(), nameLookup = new Map(), view = 'catalog', target = '', saving = false;
let ready = false;
let catalogQueryMode = 'flower';
const connection = $('connection');
const friendSelect = $('friend');
const filter = $('filter');
const search = $('search');
const rows = $('review-rows');
const renameInput = $('rename-friend');
const managementStatus = $('friend-management-status');
let managedFriend = '';

function flowerAlias(name, renames = sharedData.flowerRenames) {
  const seen = new Set();
  name = exact(name);
  if (key(name) === '粉木槿花' && !renames.has(name)) name = '粉紅木槿花';
  while (renames.has(name) && !seen.has(name)) {
    seen.add(name);
    name = renames.get(name);
  }
  return name;
}
function canonical(name) {
  name = flowerAlias(name);
  return nameLookup.get(key(name)) || exact(name);
}
function selectOptions(select, options) {
  const current = select.value;
  select.replaceChildren(select.options[0], ...options.map(name => new Option(name, name)));
  if (options.includes(current)) select.value = current;
}
const friendFilterSearch = $('friend-filter-search');
const friendFlowerSearch = $('friend-check-flower-search');
let friendCheckOwner = '', friendListQuery = '', friendListScroll = 0;

function resetFriendFlowerCheck() {
  friendFlowerSearch.value = '';
}

function setFriendCheckOwner(name) {
  if (name === friendCheckOwner) return;
  friendCheckOwner = name;
  resetFriendFlowerCheck();
}


function refreshFriendFilter() {
  const query = key(friendFilterSearch.value);
  const matches = friends.filter(name => key(name).includes(query));
  // Keep the internal selector complete. The visible UI is only a named search and clickable results.
  selectOptions(filter, friends);
  const current = filter.value;
  const list = $('friend-results');
  const showChoices = catalogQueryMode === 'friend' && !current;
  list.hidden = !showChoices;
  $('friend-filter-status').textContent = showChoices && !matches.length ? '找不到符合的好友' : '';
  if (showChoices) {
    const totals = new Map();
    for (const flower of flowers.values()) {
      for (const owner of flower.owners) totals.set(owner, (totals.get(owner)||0)+1);
    }
    list.replaceChildren(...matches.map(name=>{
      const button=make('button',undefined,'friend-result');
      button.type='button';
      const text=make('span',name,'friend-result-name');
      const count=make('small',(totals.get(name)||0)+' 種花','friend-result-count');
      button.append(text,count);
      button.onclick=()=>{openFriendCollection(name);};
      return button;
    }));
  } else {
    list.replaceChildren();
  }
  return matches;
}

function chooseFriendFilter(name) {
  const selected = friends.includes(name) ? name : '';
  if (selected && catalogQueryMode === 'friend' && !filter.value) {
    // Keep the friend list exactly as it was before opening a collection.
    friendListQuery = friendFilterSearch.value;
    friendListScroll = window.scrollY || 0;
  } else if (selected && catalogQueryMode !== 'friend') {
    friendListQuery = '';
    friendListScroll = 0;
  }
  catalogQueryMode = 'friend';
  setFriendCheckOwner(selected);
  friendFilterSearch.value = selected;
  selectOptions(filter, friends);
  filter.value = selected;
  refreshFriendFilter();
  document.dispatchEvent(new Event('flower-query-mode-updated'));
}

function openFriendCollection(name) {
  chooseFriendFilter(name);
  updateFilter();
  window.scrollTo({top:0, behavior:'auto'});
}

function returnToFriendList() {
  if (catalogQueryMode !== 'friend' || !filter.value) return;
  filter.value = '';
  setFriendCheckOwner('');
  friendFilterSearch.value = friendListQuery;
  refreshFriendFilter();
  document.dispatchEvent(new Event('flower-query-mode-updated'));
  updateFilter();
  window.scrollTo({top:friendListScroll, behavior:'auto'});
}

function initializeGradeButtons(id) {
  const select = $(id);
  const group = select.parentElement.querySelector('.grade-options');
  const shortGrade = {'':'全','仙品':'仙','華品':'華','珍品':'珍','普通':'普','普品':'普','凡品':'凡','ungraded':'未'};
  for (const option of select.options) {
    const fullLabel = option.textContent === '普通' ? '普品' : option.textContent;
    const button = make('button', shortGrade[option.value] || fullLabel);
    button.type = 'button';
    button.dataset.grade = option.value;
    button.setAttribute('aria-label', fullLabel);
    button.title = fullLabel;
    button.onclick = () => {
      select.value = option.value;
      select.dispatchEvent(new Event('change'));
    };
    group.append(button);
  }
  const updateSelection = () => {
    for (const button of group.children) {
      button.setAttribute('aria-pressed', String(button.dataset.grade === select.value));
    }
  };
  select.addEventListener('change', updateSelection);
  updateSelection();
  select.hidden = true;
  group.hidden = false;
  return updateSelection;
}

function merge(friend, names) {
  if (!friends.includes(friend)) friends.push(friend);
  for (const name of names) {
    if (!name) continue;
    if (!flowers.has(name)) flowers.set(name, {grade:'', owners:new Set()});
    flowers.get(name).owners.add(friend);
  }
}
function refresh() {
  friends.sort(byFriendName);
  nameLookup = new Map([...flowers.keys()].map(name => [key(name), name]));
  for (const name of sharedData.flowerRenames.keys()) {
    if (!nameLookup.has(key(name))) nameLookup.set(key(name), flowerAlias(name));
  }
  const counts = [
    ['friend-count', friends.length],
    ['flower-count', flowers.size],
  ];
  for (const [id, count] of counts) {
    const label = $(id);
    const value = count.toLocaleString('zh-TW');
    if (label.textContent !== value) label.textContent = value;
  }
  selectOptions(friendSelect, friends);
  refreshFriendFilter();
  updateFriendManagement();
  render();
}
function show(next) {
  view = next === 'editor' && !adminToken ? 'catalog' : next;
  if (!ready) return;
  for (const tab of document.querySelectorAll('[data-view]')) {
    if (tab.dataset.view === view) tab.setAttribute('aria-current','page');
    else tab.removeAttribute('aria-current');
  }
  $('catalog').hidden = view !== 'catalog';
  $('editor').hidden = view !== 'editor';
  $('stock-dialog').hidden = view !== 'stock';
  $('report-page').hidden = view !== 'report';
  $('history-page').hidden = view !== 'history';
  $('report-open').setAttribute('aria-pressed', String(view === 'report'));
  $('stock-open').setAttribute('aria-pressed', String(view === 'stock'));
  document.body.dataset.activeView = view;
  document.dispatchEvent(new Event('flower-catalog-updated'));
}
function flowerMatches(name, term) {
  return key(name).includes(term) || [...sharedData.flowerRenames.keys()]
    .some(old => flowerAlias(old) === name && key(old).includes(term));
}
const flowerGradeOrder = new Map([
  ['仙品', 0], ['華品', 1], ['珍品', 2], ['普通', 3], ['普品', 3], ['凡品', 4]
]);
const flowerTypeSuffixes = `
  玉葉金花 蕨葉芍藥 球根海棠 大花萱草 大花芙蓉 大花梅花草 大花馬齒莧
  牡丹菊 藍花楹 帝王花 露薇花 綠絨蒿 矮牽牛 大麗花 跳舞蘭 太陽花 飛燕草 鐵筷花
  音符花 古代稀 虞美人 燈籠花 大岩桐 山月桂 舞花薑 片栗花 娑羅蜜兒 月見草 紫藤花
  長壽花 麥冬花 鐵線蓮 格桑花 夾竹桃 海棠花 朱頂紅 木香花 薔薇 耬斗菜 六初花 石竹花
  花毛茛 薑荷花 凌霄花 松蟲草 鬱金香 瑞香花 立金花 龍面花 絲茉莉 金魚草 肖鳶尾
  福祿考 酒杯花 蛾蝶花 乒乓菊 落新婦 蜀葵花 矢車菊 彩葉草 亂子草 賈桂琳 報春花
  忘憂草 酢漿草 婆婆納 谷鳶尾 垂筒花 仙客來 石斛蘭 花煙草 四照花 花菱草 木百合
  紫露草 兔尾草 虎刺梅 非洲堇 滿天星 玉簪花 馬齒莧 香豌豆 針墊花 君子蘭 兔狸藻
  貝殼花 車軸草 馬利筋 三角梅 馬蹄蓮 風信子 如意菊 洋桔梗 荼蘼花 晚香玉
  玉蘭 臘梅 海葵 銀蓮 德鳶 蕙蘭 鶴芋 劍蘭 嘉蘭 蔦蘿 兜蘭 翠珠 杜鵑 繡球
  火焰花 美女櫻 葉蘇鐵 鳳仙花 鳥尾花 藍鈴花 太平花 琉璃草 包牡丹 沙漠玫 丁香花
  木槿花 月季 茉莉 雪柳 玫瑰 百合 向日葵 鳶尾 牡丹 芍藥
`.trim().split(/\s+/u).sort((a,b) => b.length - a.length);
const flowerGradeRank = name => flowerGradeOrder.get(flowers.get(name)?.grade) ?? 5;

function groupFlowerNames(names) {
  const ranked = names.map(name => {
    // Match the most specific type first, so 肖鳶尾 and 谷鳶尾 stay separate.
    const type = flowerTypeSuffixes.find(suffix => name.endsWith(suffix) || name.endsWith(suffix + '花')) || name;
    return {name,type,grade:flowerGradeRank(name)};
  });
  return ranked.sort((a,b) => a.grade - b.grade || byName(a.type,b.type) || byName(a.name,b.name))
    .map(flower => flower.name);
}

let catalogFlowers = [];
let renderCatalogCards;
function render() {
  const friendMode = catalogQueryMode === 'friend';
  const selected = friendMode ? filter.value : '';
  if (friendMode) setFriendCheckOwner(selected);
  const term = friendMode ? (selected ? key(friendFlowerSearch.value) : '') : key(search.value);
  $('catalog').dataset.friendSelected = String(Boolean(selected));
  const currentFriend = $('catalog-current-friend');
  currentFriend.hidden = !selected;
  currentFriend.textContent = selected ? '好友：' + selected : '';
  $('friend-back').hidden = !selected;
  $('friend-flower-check-controls').hidden = !selected;
  $('catalog-results').hidden = friendMode && !selected;
  document.querySelector('#catalog .grade-filter').hidden = friendMode && !selected;
  if (friendMode && !selected) {
    catalogFlowers = [];
    document.dispatchEvent(new Event('flower-collection-updated'));
    return;
  }
  const mode = $('layout').value;
  const matrix = mode === 'matrix';
  const grade = $('catalog-grade').value;
  const people = selected ? [selected] : friends;
  const matches = [...flowers.keys()].filter(name => {
    const flower = flowers.get(name);
    return flowerMatches(name, term) && (!selected || flower.owners.has(selected)) &&
      (!grade || (flower.grade === '普品' ? '普通' : flower.grade || 'ungraded') === grade);
  });
  catalogFlowers = groupFlowerNames(matches).map(name => [name,flowers.get(name)]);
  const table = $('inventory');
  let cardsShown = false;
  if (mode === 'cards' && renderCatalogCards) {
    try {
      renderCatalogCards();
      cardsShown = true;
    } catch (error) {
      console.error('無法顯示花卡', error);
    }
  }
  table.closest('.table-frame').hidden = cardsShown;
  $('catalog-cards').hidden = !cardsShown;
  $('catalog-card-status').hidden = mode !== 'cards' || cardsShown;
  document.dispatchEvent(new Event('flower-collection-updated'));
  if (cardsShown) return;
  table.className = matrix ? 'matrix' : '';
  const head = make('thead'), header = make('tr'), body = make('tbody');
  const columns = ['花名','品項',...(matrix ? people : ['持有人數','擁有的好友'])];
  for (const title of columns) {
    const col = make('th',title);
    col.scope = 'col';
    header.append(col);
  }
  head.append(header);
  if (!matches.length) {
    const tr = make('tr'), td = make('td','沒有符合的花種。');
    td.colSpan = columns.length;
    tr.append(td);
    body.append(tr);
  }
  for (const [name,f] of catalogFlowers) {
    const tr = make('tr'), label = make('th',name);
    label.scope = 'row';
    tr.append(label, make('td',f.grade || '—'));
    if (matrix) {
      for (const person of people) tr.append(make('td', f.owners.has(person) ? '✓' : '—', 'check'));
    } else {
      const ownership = make('td');
      for (const person of friends.filter(p => f.owners.has(p))) {
        const button = make('button',person,'owner');
        button.type = 'button';
        button.onclick = () => openFriendCollection(person);
        ownership.append(button);
      }
      if (!f.owners.size) ownership.textContent = '—';
      tr.append(make('td',f.owners.size),ownership);
    }
    body.append(tr);
  }
  table.replaceChildren(head,body);
}
function resetCatalogScroll() {
  $('catalog-cards').scrollTop = 0;
  $('inventory').closest('.table-frame').scrollTop = 0;
}
function updateFilter() {
  render();
  resetCatalogScroll();
}
// Free-text matching uses longest known names, not OCR or a required comment format.
function scanKnown(text, lookup) {
  const matches = [];
  const sorted = [...lookup].filter(([token]) => token).sort((a,b) => b[0].length - a[0].length);
  for (let i = 0; i < text.length;) {
    const found = sorted.find(([token]) => text.startsWith(token,i));
    if (!found) { i++; continue; }
    const [token,name] = found;
    // Numeric and ASCII nicknames must not match a substring of another word/number.
    if (/^[a-z0-9]+$/i.test(token) &&
        (/[a-z0-9]/i.test(text[i-1] || '') || /[a-z0-9]/i.test(text[i+token.length] || ''))) { i++; continue; }
    matches.push({name,start:i,end:i+token.length}); i += token.length;
  }
  return matches;
}
// Account search does not depend on LINE sender information.
function createAccountPicker(prefix,onChange=()=>{}) {
  const searchField=$(prefix+'-search'),results=$(prefix+'-results');
  const selectedBox=$(prefix+'-selected'),count=$(prefix+'-count'),clearButton=$(prefix+'-clear');
  const selected=new Set();
  let disabled=false;
  function render() {
    for(const name of selected)if(!friends.includes(name))selected.delete(name);
    const term=key(searchField.value);
    const matched=term?friends.filter(name=>key(name).includes(term)).sort((a,b)=>{
      const left=key(a),right=key(b);
      return Number(right===term)-Number(left===term)||Number(right.startsWith(term))-Number(left.startsWith(term))||byFriendName(a,b);
    }):[];
    results.replaceChildren();
    if(term&&!matched.length)results.append(make('small','找不到符合的帳號。','friend-update-help'));
    for(const name of matched.slice(0,16)){
      const chosen=selected.has(name);
      const button=make('button',(chosen?'✓ ':'＋ ')+name,'account-result');
      button.type='button';button.disabled=disabled;button.setAttribute('aria-pressed',String(chosen));
      button.onclick=()=>{if(disabled)return;chosen?selected.delete(name):selected.add(name);render();onChange();};
      results.append(button);
    }
    if(matched.length>16)results.append(make('small','繼續輸入可縮小搜尋範圍。','friend-update-help'));
    count.textContent=String(selected.size);clearButton.hidden=!selected.size;clearButton.disabled=disabled;
    selectedBox.replaceChildren(...[...selected].map(name=>{
      const button=make('button',name+' ×');button.type='button';button.disabled=disabled;
      button.setAttribute('aria-label','移除帳號 '+name);
      button.onclick=()=>{if(disabled)return;selected.delete(name);render();onChange();};
      return button;
    }));
    if(!selected.size)selectedBox.append(make('small','尚未選擇帳號。','friend-update-help'));
    searchField.disabled=disabled;
  }
  function clear(){selected.clear();searchField.value='';render();onChange();}
  searchField.oninput=render;
  searchField.onkeydown=e=>{
    if(e.key!=='Enter'||e.isComposing)return;
    e.preventDefault();
    const q=key(searchField.value);if(!q||disabled)return;
    const matches=friends.filter(n=>key(n).includes(q));
    const match=matches.find(n=>key(n)===q)||(matches.length===1?matches[0]:'');
    if(match){selected.add(match);render();onChange();}
  };
  clearButton.onclick=clear;
  document.addEventListener('flower-collection-updated',()=>{render();onChange();});
  render();
  return {names:()=>[...selected],render,clear,
    suggest(term){searchField.value=term;render();},
    setNames(names){selected.clear();names.filter(name=>friends.includes(name)).forEach(name=>selected.add(name));searchField.value='';render();onChange();},
    remove(name){selected.delete(name);render();onChange();},
    setDisabled(value){disabled=value;render();}};
}
// Explicit, user-managed shortcuts are local to this browser. They are game
// account names in the copied comment, not LINE sender display names.
const accountAliasKey='flower-account-shortcuts:v1:'+location.pathname.replace(/index\.html$/,'');
function readAccountAliases(){
  try{
    const data=JSON.parse(localStorage.getItem(accountAliasKey)||'[]');
    return Array.isArray(data)?data.filter(item=>item&&typeof item.alias==='string'&&Array.isArray(item.accounts)&&item.accounts.every(name=>typeof name==='string')):[];
  }catch{return [];}
}
function saveAccountAlias(alias,accounts){
  alias=exact(alias);accounts=[...new Set(accounts)];
  if(!alias||alias.length>60||!accounts.length||accounts.some(name=>!friends.includes(name)))throw Error('請輸入簡稱並選擇有效的帳號。');
  if(friends.some(name=>key(name)===key(alias)))throw Error('這個簡稱已是好友的完整暱稱，請改用其他名稱。');
  const previous=readAccountAliases().filter(item=>key(item.alias)!==key(alias));
  localStorage.setItem(accountAliasKey,JSON.stringify([...previous,{alias,accounts}]));
}
function resolveAccountToken(raw){
  const token=key(raw);
  if(!token)return null;
  const exactNames=friends.filter(name=>key(name)===token);
  if(exactNames.length===1)return {kind:'exact',accounts:exactNames,term:raw};
  if(exactNames.length>1)return {kind:'ambiguous',accounts:exactNames,term:raw};
  const alias=readAccountAliases().find(item=>key(item.alias)===token);
  if(alias){
    if(!alias.accounts.length||alias.accounts.some(name=>!friends.includes(name)))return {kind:'stale',accounts:alias.accounts.filter(name=>friends.includes(name)),term:alias.alias};
    return {kind:'alias',accounts:alias.accounts,term:alias.alias};
  }
  // Only a clear token in account position qualifies for automatic partial matching.
  // Avoid interpreting ordinary update words, numbers/timestamps or long phrases as names.
  if(token.length>24||! /^[\p{L}\p{N}\p{M}._-]+$/u.test(token)||
    /^(我|有|是|花|新增|更新|好友|帳號|花名|謝謝|感謝|拿到|獲得|已經|還有|新花|的)$/.test(token))return null;
  const matches=friends.filter(name=>key(name).includes(token));
  return matches.length===1?{kind:'partial',accounts:matches,term:raw}:matches.length>1?{kind:'ambiguous',accounts:matches,term:raw}:null;
}
function parseComments(text, defaultFriend = '', manualAccounts = []) {
  const flowerTokens = new Map([...flowers.keys()].map(name => [key(name),name]));
  for (const old of sharedData.flowerRenames.keys()) flowerTokens.set(key(old),flowerAlias(old));
  const friendTokens = new Map(friends.map(name => [key(name),name]));
  const result=[];
  const signature=accounts=>JSON.stringify([...new Set(accounts)].sort());
  const same=(a,b)=>signature(a)===signature(b);
  for (const block of text.trim().split(/\n[\t ]*\n+/u)) {
    if (!block.trim()) continue;
    const sourceLines=block.split(/\n/u).map(line=>line.trim()).filter(Boolean);
    const lines=sourceLines.map((source,lineIndex)=>{
      let compact='',offset=0;const offsets=[];
      for(const char of source){
        const chunk=key(char);
        for(let i=0;i<chunk.length;i++)offsets.push({start:offset,end:offset+char.length});
        compact+=chunk;offset+=char.length;
      }
      const flowerHits=scanKnown(compact,flowerTokens),masked=compact.split('');
      for(const hit of flowerHits)for(let i=hit.start;i<hit.end;i++)masked[i]=' ';
      // Look for an explicit leading nickname before the first detected flower.
      // Space/colon/line break and words such as "更新" are accepted, not required.
      const before=flowerHits.length?source.slice(0,offsets[flowerHits[0].start]?.start??0):source;
      const prefix=before.replace(/^\s*(?:幫|替|給|好友|帳號|暱稱|遊戲名稱|遊戲名)[\s：:]*/u,'');
      const shift=before.length-prefix.length;
      let candidate='',candidateStart=shift;
      const connector=prefix.match(/^(.*?)\s*(?:更新了?|新增了?|報上|補上|拿到|獲得|擁有|的花|有了)[\s：:]*/u);
      if(connector&&connector[1].trim())candidate=connector[1].trim();
      else if(flowerHits.length&&prefix.trim())candidate=prefix.trim().replace(/[\s、，,；;：:。！？!?（）()「」【】]+$/u,'');
      else{
        const separated=prefix.match(/^([^\s、，,；;：:。！？!?（）()「」【】]+)[\s、，,；;：:。！？!?（）()「」【】]+\S/u);
        if(separated)candidate=separated[1];
        else if(lineIndex<sourceLines.length-1)candidate=prefix.trim().replace(/[：:]$/u,'');
      }
      // An exact full name (or explicitly saved shortcut) at the start wins
      // over stripping words such as "好友" from a nickname.
      const directRegion=(before.match(/^(.*?)\s*(?:更新了?|新增了?|報上|補上|拿到|獲得|擁有|的花|有了)[\s：:]*/u)?.[1]||before).trim().replace(/[\s、，,；;：:。！？!?（）()「」【】]+$/u,'');
      const directMatch=directRegion?resolveAccountToken(directRegion):null;
      let detected=candidate?resolveAccountToken(candidate):null;
      let markerShift=shift;
      if(directMatch&&(directMatch.kind==='exact'||directMatch.kind==='alias'||directMatch.kind==='stale')){
        candidate=directRegion;detected=directMatch;candidateStart=source.indexOf(candidate);markerShift=0;
      }
      // A multi-word prefix can include one account plus unrelated text; try
      // its first explicit token without ever searching inside a flower name.
      if(!detected&&candidate){
        const first=candidate.split(/[\s、，,；;：:。！？!?（）()「」【】]+/u)[0];
        if(first&&first!==candidate){const match=resolveAccountToken(first);if(match){candidate=first;detected=match;}}
      }
      let trailingStart=-1;
      if(!detected&&flowerHits.length){
        const afterIndex=offsets[flowerHits[flowerHits.length-1].end-1]?.end??source.length;
        const tail=source.slice(afterIndex);
        // Also accept a clearly separated account shorthand after the flowers,
        // for example "華彩樂旋（嵐厚）". Do not scan through arbitrary text.
        if(/^[\s、，,；;：:（(「【]|^(?:給|帳號|好友)/u.test(tail)){
          const tailName=tail.trim().replace(/^[\s、，,；;：:（(「【]+/u,'').replace(/^(?:給|帳號|好友)[\s：:]*/u,'').replace(/[\s、，,；;：:。！？!?）)」】]+$/u,'');
          if(tailName&&!/[\s、，,；;：:。！？!?（）()「」【】]/u.test(tailName)){
            const match=resolveAccountToken(tailName);
            if(match){detected=match;candidate=tailName;trailingStart=source.indexOf(tailName,afterIndex);markerShift=0;}
          }
        }
      }
      const hits=[];
      if(detected){
        candidateStart=trailingStart>=0?trailingStart:source.indexOf(candidate,markerShift);
        const candidateEnd=candidateStart+candidate.length;
        for(let i=0;i<offsets.length;i++)if(offsets[i].start>=candidateStart&&offsets[i].end<=candidateEnd)masked[i]=' ';
        // A leading language marker is not a flower name.
        for(let i=0;i<offsets.length;i++)if(offsets[i].end<=markerShift)masked[i]=' ';
        if(trailingStart>=0){
          const lastFlowerEnd=flowerHits[flowerHits.length-1].end;
          for(let i=lastFlowerEnd;i<offsets.length;i++)if(offsets[i].end<=candidateStart)masked[i]=' ';
        }
        const updateConnector=source.slice(candidateEnd).match(/^\s*(?:更新了?|新增了?|報上|補上|拿到|獲得|擁有|的花|有了)[\s：:]*/u);
        if(updateConnector){
          const connectorEnd=candidateEnd+updateConnector[0].length;
          for(let i=0;i<offsets.length;i++)if(offsets[i].start>=candidateEnd&&offsets[i].end<=connectorEnd)masked[i]=' ';
        }
        hits.push(detected);
      }
      // Match explicit complete nicknames elsewhere, after removing known
      // flower names and the resolved leading token. Never infer abbreviations there.
      for(const hit of scanKnown(masked.join(''),friendTokens)){
        const overlapsLeading=detected&&offsets[hit.start]?.start>=candidateStart&&offsets[hit.start]?.start<candidateStart+candidate.length;
        const start=offsets[hit.start]?.start,end=offsets[hit.end-1]?.end;
        const delim=/[\s、，,；;：:。！？!?（）()「」【】]/u;
        const left=hit.start===0||masked[hit.start-1]===' '||delim.test(source[start-1]||'');
        const right=hit.end===compact.length||masked[hit.end]===' '||delim.test(source[end]||'')||/^(更新|新增|報上|補上|拿到|獲得|擁有)/u.test(source.slice(end));
        if(overlapsLeading||!left||!right)continue;
        hits.push({kind:'exact',term:hit.name,accounts:[hit.name]});
        for(let i=hit.start;i<hit.end;i++)masked[i]=' ';
      }
      const ambiguous=hits.find(hit=>hit.kind==='ambiguous'||hit.kind==='stale');
      const valid=hits.filter(hit=>hit.kind!=='ambiguous'&&hit.kind!=='stale');
      const sets=[...new Map(valid.map(hit=>[signature(hit.accounts),hit.accounts])).values()];
      const accounts=sets.length===1&&!ambiguous?sets[0]:[];
      const issue=ambiguous||(sets.length>1?{kind:'ambiguous',accounts:[...new Set(sets.flat())],term:valid.map(hit=>hit.term).join('、')}:null);
      const abbreviation=detected&&(detected.kind==='partial'||detected.kind==='ambiguous'||detected.kind==='alias')?detected:null;
      const leftover=[...masked.join('').matchAll(/[^\s、，,；;：:。！？!?（）()「」【】]+/gu)].flatMap(match=>{
        const start=offsets[match.index],end=offsets[match.index+match[0].length-1];
        return start&&end?source.slice(start.start,end.end).split(/[\s、，,；;：:。！？!?（）()「」【】]+/u):[];
      }).filter(Boolean)
        .filter(word=>!/^([0-9]+(小時|分鐘|天)前|謝謝|感謝|新增|更新|還有|擁有|有|我|是|花名|已經|拿到|獲得|再加|新花|的)$/u.test(word));
      const candidateHint=!detected&&candidate&&!hits.length&&candidate.length<=60?candidate:'';
      return {source,flowerHits,accounts,issue,abbreviation,leftover,candidateHint};
    });
    const blockSets=[...new Map(lines.filter(line=>line.accounts.length).map(line=>[signature(line.accounts),line.accounts])).values()];
    const blockIssue=lines.find(line=>line.issue)?.issue;
    // Track a header across the following flower-only lines.
    let header=[],headerIssue=null,headerAbbr=null;
    for(const line of lines){
      const {source,flowerHits,accounts,issue,abbreviation,leftover,candidateHint}=line;
      if(!flowerHits.length&&!leftover.length&&(accounts.length||issue)){
        header=accounts;headerIssue=issue;headerAbbr=abbreviation;continue;
      }
      const activeIssue=issue||(!accounts.length?headerIssue||blockIssue:null);
      const assigned=accounts.length?accounts:activeIssue?[]:header.length?header:defaultFriend?[defaultFriend]:blockSets.length===1?blockSets[0]:[];
      const abbr=abbreviation||(!accounts.length?headerAbbr:null);
      if(issue){header=[];headerIssue=issue;headerAbbr=abbreviation;}
      else if(accounts.length&&(!header.length||!same(header,accounts))){header=[];headerIssue=null;headerAbbr=null;}
      const owners=assigned.length?assigned:[''];
      const entries=[];
      for(const flower of [...new Set(flowerHits.map(hit=>hit.name))])entries.push({flower,source});
      for(const residue of leftover)entries.push({flower:'',source:flowerHits.length?'未比對：'+residue:source,suggestion:residue});
      for(const friend of owners)for(const entry of entries)result.push({...entry,friend,issue:activeIssue,abbreviation:abbr,candidateHint});
    }
  }
  return result;
}
// A compact visual projection grouped by account. Internal editable rows stay
// hidden so existing deduplication and publication behavior are unchanged.
const reviewExpanded = new Map();
let reviewEditRows=[],reviewEditDraft=null;
function reviewButton(text,cls,action,label='') {
  const button=make('button',text,cls);button.type='button';button.disabled=saving;
  if(label)button.setAttribute('aria-label',label);
  button.onclick=action;return button;
}
function removeReviewItems(items) {
  if(saving)return;
  for(const item of items)item.remove();
  classify();
}
function applyReviewSuggestion(items,suggestion) {
  if(saving)return;
  for(const item of items)if(!item.querySelector('.review-flower').value)item.querySelector('.review-flower').value=suggestion;
  classify();
}
// A real, touch-scrollable candidate strip makes iOS datalist limits irrelevant.
function reviewChoiceMatches(kind,raw){
  const term=key(raw);
  const aliasMatches=kind==='friend'&&term?new Set(resolveAccountToken(raw)?.accounts||[]):new Set();
  const candidates=kind==='friend'?friends:[...flowers.keys()];
  const rank=name=>key(name)===term?0:key(name).startsWith(term)?1:key(name).includes(term)?2:3;
  return candidates.filter(name=>!term||(kind==='friend'?(key(name).includes(term)||aliasMatches.has(name)):flowerMatches(name,term)))
    .sort((a,b)=>rank(a)-rank(b)||(kind==='friend'?byFriendName(a,b):byName(a,b)));
}
function renderReviewChoices(kind){
  const prefix='review-edit-'+kind,input=$(prefix),panel=$(prefix+'-choices'),track=$(prefix+'-track');
  if(kind==='friend'&&$('review-edit-friend-field').hidden)return;
  $('review-edit-'+(kind==='friend'?'flower':'friend')+'-choices').hidden=true;
  panel.hidden=false;
  const matches=reviewChoiceMatches(kind,input.value);
  const label=kind==='friend'?'帳號':'花名';
  $(prefix+'-count').textContent=matches.length?'找到 '+matches.length+' 個'+label:'沒有符合的'+label;
  panel.querySelector('.review-swipe-hint').hidden=matches.length<2;
  track.replaceChildren(...matches.map(name=>{
    const button=make('button',name,'review-swipe-option');button.type='button';
    button.setAttribute('aria-pressed',String(exact(input.value)===name));
    button.onclick=()=>{
      input.value=name;
      input.blur();
      $('review-edit-message').textContent='';
      renderReviewChoices(kind);
    };
    return button;
  }));
  track.hidden=!matches.length;
  track.scrollLeft=0;
}
for(const kind of ['friend','flower']){
  const input=$('review-edit-'+kind);
  input.addEventListener('focus',()=>renderReviewChoices(kind));
  input.addEventListener('input',event=>{if(!event.isComposing)renderReviewChoices(kind);});
  input.addEventListener('compositionend',()=>renderReviewChoices(kind));
}
// Safari's onscreen keyboard may not resize the layout viewport. Keep the
// dialog scrollable within the visible height while editing.
function fitReviewDialog(){
  const dialog=$('review-edit-dialog');
  if(dialog.open&&window.visualViewport)dialog.style.setProperty('--review-visible-height',window.visualViewport.height+'px');
}
if(window.visualViewport)window.visualViewport.addEventListener('resize',fitReviewDialog);
function openReviewEdit(items,draft=null) {
  if(saving||!items.length)return;
  reviewEditRows=items;reviewEditDraft=draft;
  const row=items[0],dialog=$('review-edit-dialog');
  const accounts=[...new Set(items.map(item=>exact(item.querySelector('.review-friend').value)))];
  $('review-edit-title').textContent=items.length>1?'確認花名（'+items.length+' 個帳號）':'編輯待更新項目';
  $('review-edit-friend-field').hidden=items.length>1;
  $('review-edit-friend').value=accounts[0]||'';
  $('review-edit-flower').value=row.querySelector('.review-flower').value||row.dataset.suggestion||'';
  $('review-edit-source').textContent=items.length>1?'帳號：'+accounts.join('、'):(row.dataset.source||'');
  $('review-edit-message').textContent='';
  dialog.showModal();
  const kind=items.length===1&&!accounts[0]?'friend':'flower';
  renderReviewChoices(kind);
  $('review-edit-'+kind).focus();
  fitReviewDialog();
}
$('review-edit-form').onsubmit=event=>{
  event.preventDefault();
  if(!reviewEditRows.length)return;
  const flower=canonical($('review-edit-flower').value),friend=exact($('review-edit-friend').value);
  if(!flower||(reviewEditRows.length===1&&!friend)) {
    $('review-edit-message').textContent='請確認帳號及花名。';return;
  }
  for(const row of reviewEditRows){
    if(reviewEditRows.length===1)row.querySelector('.review-friend').value=friend;
    row.querySelector('.review-flower').value=flower;
  }
  reviewEditDraft=null;reviewEditRows=[];$('review-edit-dialog').close();classify();
};
$('review-edit-cancel').onclick=()=>$('review-edit-dialog').close();
$('review-edit-dialog').addEventListener('close',()=>{
  if(reviewEditDraft){reviewEditDraft.remove();reviewEditDraft=null;classify();}
  reviewEditRows=[];
  $('review-edit-friend-choices').hidden=true;
  $('review-edit-flower-choices').hidden=true;
  $('review-edit-dialog').style.removeProperty('--review-visible-height');
});
function groupByAccount(items) {
  const groups=new Map();
  for(const item of items){if(!groups.has(item.friend))groups.set(item.friend,[]);groups.get(item.friend).push(item);}
  return [...groups].sort((a,b)=>byFriendName(a[0],b[0]));
}
function refreshGroupToggle() {
  const groups=[...$('review-ready-groups').querySelectorAll('details')];
  $('review-toggle-groups').hidden=groups.length<2;
  $('review-toggle-groups').textContent=groups.length&&groups.every(group=>group.open)?'收合全部':'展開全部';
}
$('review-toggle-groups').onclick=()=>{
  const groups=[...$('review-ready-groups').querySelectorAll('details')];
  const open=groups.some(group=>!group.open);
  for(const group of groups){group.open=open;reviewExpanded.set(group.dataset.account,open);}
  refreshGroupToggle();
};
function reviewFlowerChip(item,skipped=false) {
  const chip=make('div',undefined,'review-flower-chip'+(item.kind==='new'?' review-chip-new':'')+(skipped?' review-chip-skipped':''));
  const label=reviewButton(item.name,'review-flower-name',()=>openReviewEdit([item.row]),'編輯 '+item.friend+' 的 '+item.name);
  if(item.kind==='new')label.append(make('small','新花種','review-chip-tag'));
  if(skipped)label.append(make('small',item.label,'review-chip-tag'));
  const remove=reviewButton('×','review-flower-remove',()=>removeReviewItems([item.row]),'移除 '+item.friend+' 的 '+item.name);
  chip.append(label,remove);return chip;
}
function renderReviewOverview(items,counts) {
  const {additions,skipped,pending}=counts;
  $('review-add-count').textContent=String(additions);
  $('review-pending-count').textContent=String(pending);
  $('review-skip-count').textContent=String(skipped);
  $('review-skipped-count').textContent=String(skipped);
  $('review-pending-section').hidden=!pending;
  $('review-ready-section').hidden=!additions;
  $('review-skipped').hidden=!skipped;
  $('review-save-note').textContent=pending?'請先確認或略過 '+pending+' 筆未辨識項目，再儲存。':additions?'':'目前沒有需要新增的持有紀錄。';
  $('save').disabled=saving||Boolean(pending)||!additions;
  $('save').textContent=additions?'儲存 '+additions+' 筆新增紀錄':'沒有新增紀錄';

  // Merge an unidentified flower copied from one comment across selected accounts.
  const pendingGroups=new Map();
  for(const item of items.filter(item=>item.pending)){
    const group=item.row.dataset.group,suggestion=item.row.dataset.suggestion;
    const id=group&&suggestion&&!item.name&&item.friend?JSON.stringify([group,suggestion]):item.row;
    if(!pendingGroups.has(id))pendingGroups.set(id,[]);pendingGroups.get(id).push(item);
  }
  $('review-pending-list').replaceChildren(...[...pendingGroups.values()].map(entries=>{
    const card=make('div',undefined,'review-pending-item');
    const first=entries[0],names=[...new Set(entries.map(item=>item.friend||'未指定帳號'))];
    const suggestion=first.row.dataset.suggestion;
    const title=make('strong',first.name||suggestion||'未確認花名');
    const detail=make('small',names.join('、'),'review-pending-accounts');
    const content=make('div',undefined,'review-pending-content');content.append(title,detail);
    if(!suggestion&&first.row.dataset.source)content.append(make('small',first.row.dataset.source,'review-pending-source'));
    const actions=make('div',undefined,'review-pending-actions');
    if(suggestion&&!first.name&&names.every(n=>n!=='未指定帳號'))actions.append(reviewButton('帶入','review-confirm-button',()=>applyReviewSuggestion(entries.map(e=>e.row),suggestion),'確認花名 '+suggestion));
    actions.append(reviewButton('編輯','review-text-button',()=>openReviewEdit(entries.map(e=>e.row))),
      reviewButton('移除','review-text-button review-remove-button',()=>removeReviewItems(entries.map(e=>e.row))));
    card.append(content,actions);return card;
  }));

  const ready=groupByAccount(items.filter(item=>!item.pending&&item.kind!=='skip'));
  $('review-ready-groups').replaceChildren(...ready.map(([friend,entries])=>{
    const detail=make('details',undefined,'review-account-group');detail.dataset.account=friend;
    detail.open=reviewExpanded.has(friend)?reviewExpanded.get(friend):ready.length<=5;
    const summary=make('summary');
    const accountLabel=make('span',friend,'review-account-name');
    if(!friends.includes(friend))accountLabel.append(make('small',' 新帳號','review-chip-tag'));
    summary.append(accountLabel,make('span',entries.length+' 朵','review-account-total'));
    summary.onclick=()=>reviewExpanded.set(friend,!detail.open);
    const chips=make('div',undefined,'review-flower-chips');chips.append(...entries.map(item=>reviewFlowerChip(item)));
    detail.append(summary,chips);
    detail.ontoggle=()=>{if(detail.isConnected!==false)refreshGroupToggle();};
    return detail;
  }));
  refreshGroupToggle();
  $('review-skipped-groups').replaceChildren(...groupByAccount(items.filter(item=>!item.pending&&item.kind==='skip')).map(([friend,entries])=>{
    const group=make('div',undefined,'review-skipped-account');
    group.append(make('strong',friend),make('small',entries.length+' 筆','review-skipped-total'));
    const chips=make('div',undefined,'review-flower-chips');chips.append(...entries.map(item=>reviewFlowerChip(item,true)));
    group.append(chips);return group;
  }));
}
function classify() {
  const seen = new Set(),items=[];let additions=0,skipped=0,pending=0;
  for (const row of rows.children) {
    const friend = exact(row.querySelector('.review-friend').value);
    const name = canonical(row.querySelector('.review-flower').value);
    const known = flowers.get(name),pair=JSON.stringify([friend,name]);
    const [label,kind] = !friend ? ['待選帳號','skip'] : !name ? ['待確認花名','skip'] :
      seen.has(pair) ? ['重複列','skip'] : known?.owners.has(friend) ? ['好友已擁有','skip'] :
      known ? ['新增持有','add'] : ['新花種（請核對）','new'];
    const status=row.querySelector('.badge');status.textContent=label;status.dataset.kind=kind;
    const unconfirmed=!friend||!name;
    if(unconfirmed)pending++;else if(kind==='skip')skipped++;else additions++;
    if(friend&&name)seen.add(pair);
    items.push({row,friend,name,label,kind,pending:unconfirmed});
  }
  $('review').hidden=!rows.children.length;$('jump-review').hidden=!rows.children.length;
  $('batch-queue-count').textContent=String(rows.children.length);
  $('target').textContent='共 '+rows.children.length+' 筆｜預計新增 '+additions+' 筆｜跳過 '+skipped+' 筆｜待確認 '+pending+' 筆';
  renderReviewOverview(items,{additions,skipped,pending});
}
function addRow(name='', friend='', source='', suggestion='', group='') {
  const row=make('div',undefined,'batch-review-row');
  row.dataset.suggestion=suggestion;row.dataset.group=group;row.dataset.source=source;
  const friendInput=make('input',undefined,'review-friend');friendInput.value=friend;
  const flowerInput=make('input',undefined,'review-flower');flowerInput.value=name;
  const status=make('span',undefined,'badge');
  row.append(friendInput,flowerInput,status);rows.append(row);return row;
}
document.querySelectorAll('[data-view]').forEach(btn => btn.onclick = () => show(btn.dataset.view));
for (const button of document.querySelectorAll('[data-clear-search]')) {
  const field = $(button.dataset.clearSearch);
  button.onclick = () => {
    field.value = '';
    field.focus();
    field.dispatchEvent(new Event('input', {bubbles:true}));
  };
}
search.oninput = filter.onchange = $('layout').onchange = $('catalog-grade').onchange = updateFilter;
friendFlowerSearch.oninput = updateFilter;
$('friend-back').onclick = returnToFriendList;
friendFilterSearch.oninput = () => {
  // If the user starts another friend search, remove the previous selection immediately.
  if (key(friendFilterSearch.value) !== key(filter.value)) filter.value = '';
  refreshFriendFilter();
  updateFilter();
};
friendFilterSearch.onkeydown = event => {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  const query = key(friendFilterSearch.value);
  if (!query) return;
  const matches = refreshFriendFilter();
  const match = matches.find(name => key(name) === query) || (matches.length === 1 ? matches[0] : '');
  if (!match) return;
  openFriendCollection(match);
};
initializeGradeButtons('catalog-grade');
function updateFriendManagement() {
  const friend = friendSelect.value;
  $('new-field').hidden = Boolean(friend);
  $('create-empty-friend').hidden = Boolean(friend);
  $('friend-management').hidden = !friend;
  if (friend !== managedFriend) {
    managedFriend = friend;
    renameInput.value = friend;
    $('friend-flower-search').value = '';
    managementStatus.textContent = '';
  }
  const list = $('friend-flowers');
  const term = key($('friend-flower-search').value);
  list.replaceChildren();
  for (const [name, flower] of flowers) {
    if (!friend || !flower.owners.has(friend) || !flowerMatches(name, term)) continue;
    const item = make('li');
    const button = make('button', '刪除這朵', 'danger');
    button.type = 'button';
    button.setAttribute('aria-label', '刪除「' + name + '」的持有紀錄');
    button.onclick = () => {
      if (confirm('確定從「' + friend + '」的花冊刪除「' + name + '」？')) {
        editFriend({friend, flower:name});
      }
    };
    item.append(make('span', name), button);
    list.append(item);
  }
  const empty = $('friend-flower-empty');
  empty.textContent = term ? '找不到符合的花。' : '這位好友目前沒有花。';
  empty.hidden = Boolean(list.children.length);
}
friendSelect.onchange = updateFriendManagement;
$('friend-flower-search').oninput = updateFriendManagement;
$('friend-flower-search').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
};

$('save-friend-name').onclick = () => {
  const friend = friendSelect.value;
  const newName = exact(renameInput.value);
  if (!newName) {
    managementStatus.textContent = '請輸入好友名稱。';
    renameInput.focus();
    return;
  }
  if (friend && newName !== friend) editFriend({friend, newName});
};
renameInput.onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    $('save-friend-name').click();
  }
};
$('delete-friend').onclick = () => {
  const friend = friendSelect.value;
  if (friend && confirm('確定刪除「' + friend + '」和這位好友的所有持有紀錄？')) {
    editFriend({friend});
  }
};

async function editFriend(edit) {
  if (saving || $('review-button').disabled) return;
  const {friend, newName, flower} = edit;
  const fields = $('friend-management-fields');
  saving = fields.disabled = friendSelect.disabled = $('review-button').disabled = true;
  managementStatus.textContent = '正在儲存…';
  try {
    await publishRecords([], edit);
    const selectedFilter = filter.value;
    load();
    if (selectedFilter === friend) {
      chooseFriendFilter(newName || (flower ? friend : ''));
      updateFilter();
    }
    if (newName || flower) {
      friendSelect.value = newName || friend;
      updateFriendManagement();
      managementStatus.textContent = newName ? '已更新好友名稱。' : '已刪除這筆持有紀錄。';
    } else {
      $('new-friend').value = '';
      $('new-friend').focus();
      connection.textContent = '已刪除「' + friend + '」。可以重新輸入好友資料。';
    }
  } catch (error) {
    managementStatus.textContent = error.message || '儲存失敗，請重試。';
  } finally {
    saving = fields.disabled = friendSelect.disabled = $('review-button').disabled = false;
  }
}
const batchPicker=createAccountPicker('batch-account');let batchGroup=0;
const aliasPicker=createAccountPicker('alias-account');
let rememberAlias=null;
function renderAliasList(){
  const entries=readAccountAliases().sort((a,b)=>byFriendName(a.alias,b.alias));
  $('account-alias-count').textContent=entries.length?'（'+entries.length+'）':'';
  $('account-alias-list').replaceChildren(...entries.map(entry=>{
    const row=make('div',undefined,'account-alias-row'),info=make('div');
    info.append(make('strong',entry.alias),make('small',entry.accounts.join('、')));
    if(entry.accounts.some(name=>!friends.includes(name)))info.append(make('small','含已更名或移除的帳號，請重新設定。','friend-update-help'));
    const edit=make('button','編輯','review-text-button');edit.type='button';
    edit.onclick=()=>{$('account-alias-name').value=entry.alias;aliasPicker.setNames(entry.accounts);$('account-alias-name').focus();};
    const remove=make('button','移除','review-text-button review-remove-button');remove.type='button';
    remove.onclick=()=>{if(confirm('確定移除簡稱「'+entry.alias+'」的對照？')){try{localStorage.setItem(accountAliasKey,JSON.stringify(readAccountAliases().filter(item=>key(item.alias)!==key(entry.alias))));renderAliasList();}catch{$('account-alias-status').textContent='此裝置無法儲存設定。';}}};
    row.append(info,edit,remove);return row;
  }));
}
$('account-alias-save').onclick=()=>{
  const alias=$('account-alias-name').value,accounts=aliasPicker.names();
  try{saveAccountAlias(alias,accounts);$('account-alias-status').textContent='已儲存簡稱「'+alias.trim()+'」。';$('account-alias-name').value='';aliasPicker.clear();renderAliasList();}
  catch(error){$('account-alias-status').textContent=error.message||'無法儲存簡稱。';}
};
$('batch-remember-alias').onclick=()=>{
  if(!rememberAlias)return;
  if(rememberAlias.setup){
    $('account-alias-panel').open=true;$('account-alias-name').value=rememberAlias.term;aliasPicker.setNames(batchPicker.names());
    $('account-alias-panel').scrollIntoView({block:'start',behavior:'smooth'});$('account-alias-name').focus();return;
  }
  try{saveAccountAlias(rememberAlias.term,rememberAlias.accounts);$('progress').textContent='已記住「'+rememberAlias.term+'」＝ '+rememberAlias.accounts.join('、')+'。';rememberAlias=null;$('batch-remember-alias').hidden=true;renderAliasList();}
  catch(error){$('progress').textContent=error.message;}
};
document.addEventListener('flower-collection-updated',renderAliasList);renderAliasList();

$('create-empty-friend').onclick=async()=>{
  const name=exact($('new-friend').value);
  if(!adminToken||saving||friendSelect.value)return;
  if(!name||friends.includes(name)){$('create-friend-status').textContent='請輸入尚未建立的新好友名稱。';return;}
  if(!confirm('確定新增好友「'+name+'」？'))return;
  saving=true;$('create-empty-friend').disabled=true;
  try{await publishRecords([{friend:name,flower:''}]);$('new-friend').value='';load();$('create-friend-status').textContent='已新增好友「'+name+'」。';}
  catch(error){$('create-friend-status').textContent=error.message||'新增失敗，請重試。';}
  finally{saving=false;$('create-empty-friend').disabled=false;}
};
$('entry').onsubmit = event => {
  event.preventDefault();
  if (!adminToken || saving)return;
  const raw=$('manual').value;
  if(!raw.trim()){$('progress').textContent='請先貼上這一則留言。';return;}
  const selected=batchPicker.names();
  const parsed=parseComments(raw,'',selected);
  rememberAlias=null;$('batch-remember-alias').hidden=true;
  if(!parsed.length){$('progress').textContent='沒有找到花名，請檢查留言內容或手動補上。';return;}
  if(!selected.length&&parsed.some(item=>!item.friend)){
    const issue=parsed.find(item=>item.issue)?.issue;
    if(issue){
      $('progress').textContent=issue.kind==='stale'?'簡稱「'+issue.term+'」的帳號已變更，請重新選擇。':'簡稱「'+issue.term+'」可能對應：'+issue.accounts.join('、')+'。請勾選正確帳號。';
      if(issue.kind!=='stale'&&!issue.term.includes('、'))batchPicker.suggest(issue.term);
    }else{
      $('progress').textContent='留言沒有明確的遊戲暱稱，請先搜尋並勾選對應帳號。';
      const hint=parsed.find(item=>item.candidateHint)?.candidateHint;
      if(hint){rememberAlias={term:hint,setup:true};$('batch-remember-alias').textContent='如果「'+hint+'」是帳號簡稱，設定對照';$('batch-remember-alias').hidden=false;}
    }
    $('batch-account-search').focus();return;
  }
  const recognized=[...new Set(parsed.map(item=>item.friend).filter(Boolean))];
  if(selected.length&&recognized.length&&recognized.some(name=>!selected.includes(name))&&
     !confirm('留言辨識到 '+recognized.join('、')+'，目前勾選 '+selected.join('、')+'。確定套用至你勾選的帳號？'))return;
  let entries=selected.length?selected.flatMap(friend=>parsed.map(item=>({...item,friend}))):parsed;
  // Deduplicate within this comment only; all prior staged entries are preserved.
  const seen=new Set();entries=entries.filter(item=>{
    const id=JSON.stringify([item.friend,item.flower||'',item.flower?'':item.suggestion||item.source]);
    if(seen.has(id))return false;seen.add(id);return true;
  });
  const shortcut=parsed.map(item=>item.abbreviation).filter(Boolean);
  const shortcutTerms=[...new Set(shortcut.map(item=>key(item.term)))];
  if(selected.length&&shortcutTerms.length===1&&shortcut[0].kind!=='alias'&&!friends.some(name=>key(name)===key(shortcut[0].term))){
    rememberAlias={term:shortcut[0].term,accounts:selected};
    $('batch-remember-alias').textContent='記住「'+rememberAlias.term+'」為這組帳號';
    $('batch-remember-alias').hidden=false;
  }
  const group=String(++batchGroup);
  for(const item of entries)addRow(item.flower,item.friend,item.flower?'' :item.source,item.suggestion,group);
  batchPicker.clear();$('manual').value='';
  $('review-message').textContent='';
  classify();$('progress').textContent='這一則已加入 '+entries.length+' 筆；可繼續貼下一則。';
  $('manual').focus();
};
$('add-row').onclick=()=>{const row=addRow('','');classify();openReviewEdit([row],row);};
$('skip-unmatched').onclick=()=>{const pending=[...rows.children].filter(row=>!exact(row.querySelector('.review-friend').value)||!exact(row.querySelector('.review-flower').value));if(pending.length&&confirm('確定略過全部 '+pending.length+' 筆未確認項目？'))removeReviewItems(pending);};
$('back').onclick=()=>{$('entry').scrollIntoView({block:'start'});$('manual').focus();};
$('jump-review').onclick=()=>{$('review').scrollIntoView({block:'start',behavior:'smooth'});};
$('clear-review').onclick=()=>{if(confirm('確定清空尚未儲存的待更新清單？')){rows.replaceChildren();reviewExpanded.clear();classify();$('progress').textContent='已清空待更新清單。';}};
$('save').onclick=async()=>{
  if(saving || !adminToken)return;
  const parsed=[...rows.children].map(row=>({
    friend:exact(row.querySelector('.review-friend').value),flower:canonical(row.querySelector('.review-flower').value)
  }));
  const incomplete=parsed.find(row=>!row.friend || !row.flower);
  if(incomplete){$('review-message').textContent='還有未確認的好友或花名，請補上或移除該列。';return;}
  const records=combinedRecords(parsed).filter(row=>!flowers.get(row.flower)?.owners.has(row.friend));
  const newFriends=records.filter(row=>!friends.includes(row.friend)).map(row=>row.friend);
  const newFlowers=records.filter(row=>!flowers.has(row.flower)).map(row=>row.flower);
  if(!records.length){$('review-message').textContent='沒有新的持有紀錄可更新。';return;}
  if((newFriends.length || newFlowers.length) && !confirm('含新增好友或未收錄的花名，確定已核對？'))return;
  saving=true;$('review-button').disabled=true;batchPicker.setDisabled(true);
  for(const field of $('review').querySelectorAll('input,button'))field.disabled=true;
  $('review-message').textContent='正在儲存全部…';
  try {
    await publishRecords(records);
    try{saveRecords(records);}catch{}
    rows.replaceChildren();reviewExpanded.clear();classify();
    $('progress').textContent='已批次更新 '+new Set(records.map(row=>row.friend)).size+' 位好友，新增 '+records.length+' 筆持有紀錄。';
    load();
  }catch(error){$('review-message').textContent=error.message||'儲存失敗，請重試。';}
  finally{saving=false;$('review-button').disabled=false;batchPicker.setDisabled(false);for(const field of $('review').querySelectorAll('input,button'))field.disabled=false;classify();}
};
function showUpdatedFriend(friend, addedCount) {
  load();
  friendSelect.value = friend;
  friendSelect.onchange();
  chooseFriendFilter(friend);
  const grade = $('catalog-grade');
  grade.value = '';
  grade.dispatchEvent(new Event('change'));
  show('catalog');
  connection.textContent = '已儲存「' + friend + '」的花冊，新增 ' + addedCount + ' 個持有紀錄。';
}

const storageKey = 'flower-inventory:v1:' + location.pathname.replace(/index\.html$/, '');
function readRecords() {
  return JSON.parse(localStorage.getItem(storageKey) || '[]');
}
function saveRecords(records) {
  const combined = new Map();
  for (const row of [...readRecords(), ...records]) {
    combined.set(JSON.stringify([row.friend,row.flower]), row);
  }
  localStorage.setItem(storageKey, JSON.stringify([...combined.values()]));
}
const customFlowerNames = new Set();

function load(message = '') {
  friends = [];
  flowers = new Map();
  for (const [name, data] of Object.entries(seed.flowers)) {
    const corrected = flowerAlias(name);
    const existing = flowers.get(corrected);
    if (!existing || name === corrected || !existing.grade) {
      flowers.set(corrected, {grade:data.grade, owners:new Set()});
    }
  }
  for (const name of sharedData.flowerRenames.values()) {
    const corrected = flowerAlias(name);
    if (!flowers.has(corrected)) flowers.set(corrected, {grade:'', owners:new Set()});
  }
  for (const name of customFlowerNames) {
    const corrected = flowerAlias(name);
    if (!flowers.has(corrected)) flowers.set(corrected, {grade:'', owners:new Set()});
  }
  for (const [name, grade] of sharedData.flowerGrades) {
    const corrected = flowerAlias(name);
    if (!flowers.has(corrected)) flowers.set(corrected, {grade:'', owners:new Set()});
    flowers.get(corrected).grade = grade;
  }
  try {
    for (const {friend,flower} of effectiveRecords(sharedData, readRecords())) merge(friend,[flower]);
    connection.textContent = message || (friends.length ? '' : '第一次使用時，可以匯入好友備份或新增好友。');
  } catch {
    connection.textContent = '目前無法讀取瀏覽器的花冊資料。';
  }
  ready = true;
  refresh();
  show(view);
}
$('export-backup').onclick = () => {
  try {
    const file = new Blob([JSON.stringify({version:1,records:effectiveRecords(sharedData,readRecords())})],{type:'application/json'});
    const url = URL.createObjectURL(file);
    const link = make('a');
    link.href = url;
    link.download = 'flower-inventory-backup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { connection.textContent = '無法匯出好友備份。'; }
};
$('import-backup').onclick = () => $('backup-file').click();
$('backup-file').onchange = async () => {
  const file = $('backup-file').files[0];
  $('backup-file').value = '';
  if (!file || !adminToken) return;
  try {
    const data = JSON.parse(await file.text());
    if (!adminToken) return;
    if (data?.version !== 1 || !Array.isArray(data.records) ||
        data.records.some(r => !r || typeof r.friend !== 'string' || !r.friend.trim() ||
          r.friend.length > 80 || typeof r.flower !== 'string' || r.flower.length > 80)) {
      throw new Error('備份格式有誤。');
    }
    saveRecords(data.records.map(({friend,flower}) => ({friend:exact(friend),flower:canonical(flower)})));
    load('已合併好友備份與目前的持有紀錄。');
    if (!$('review').hidden) classify();
  } catch (error) {
    connection.textContent = '匯入失敗。' + (error.message || '');
  }
};
window.addEventListener('storage', event => {
  if (event.key !== storageKey) return;
  load();
  if (!$('review').hidden) classify();
});
window.addEventListener('load', () => {
  if (renderCatalogCards) return;
  $('flower-stats').setAttribute('aria-busy','false');
});

let adminToken = '';
let adminLoginAttempt = 0;
const adminPanel = $('admin-panel');
const adminOpen = $('admin-open');
const adminLoginButton = $('admin-login-button');
const tokenInput = $('shared-token');
const tokenShortcut = $('token-shortcut');
const tokenText = $('token-text');
const tokenTextLabel = $('token-text-label');
function setTokenShortcut(enabled) {
  tokenTextLabel.hidden = !enabled;
  $('token-password-label').hidden = enabled;
  tokenShortcut.setAttribute('aria-expanded', String(enabled));
  tokenShortcut.textContent = enabled ? '改用密碼欄位' : '使用替代文字';
  if (!enabled) tokenText.value = '';
}
tokenShortcut.onclick = () => {
  const enabled = tokenTextLabel.hidden;
  setTokenShortcut(enabled);
  (enabled ? tokenText : tokenInput).focus();
};
adminOpen.onclick = () => adminPanel.showModal();
$('admin-close').onclick = () => adminPanel.close();
adminPanel.addEventListener('close', () => {
  adminLoginAttempt++;
  adminLoginButton.disabled = false;
  tokenInput.value = '';
  setTokenShortcut(false);
  if (!adminToken) $('admin-login-status').textContent = '';
});
function updateAdminView() {
  adminOpen.textContent = $('admin-panel-title').textContent = adminToken ? '管理員工具' : '管理員登入';
  for (const field of document.querySelectorAll('[data-admin]')) field.hidden = !adminToken;
  $('admin-login').hidden = Boolean(adminToken);
  if (adminToken) setTokenShortcut(false);
  if (view === 'editor' && !adminToken) show('catalog');
  document.dispatchEvent(new Event('flower-admin-updated'));
}
$('admin-login').onsubmit = async (event) => {
  event.preventDefault();
  if (adminLoginButton.disabled || !adminPanel.open) return;
  const token = (tokenTextLabel.hidden ? tokenInput : tokenText).value.trim();
  if (!token) return;
  const attempt = ++adminLoginAttempt;
  setTokenShortcut(false);
  adminLoginButton.disabled = true;
  const status = $('admin-login-status');
  status.textContent = '驗證權杖中…';
  try {
    const headers = {Authorization:'Bearer ' + token, Accept:'application/vnd.github+json'};
    const request = {headers,cache:'no-store',signal:AbortSignal.timeout(12000)};
    const account = await fetch('https://api.github.com/user',request);
    if (!account.ok) throw new Error('權杖驗證失敗，請確認是否有效。');
    const repository = await fetch(FLOWER_API,request);
    if (!repository.ok || (await repository.json()).permissions?.push === false) {
      throw new Error('這組權杖無法管理 ' + FLOWER_REPO + '，請確認專案授權。');
    }
    if (attempt !== adminLoginAttempt || !adminPanel.open) return;
    adminToken = token;
    tokenInput.value = '';
    status.textContent = '已登入管理模式。';
    updateAdminView();
    adminPanel.close();
  } catch (error) {
    if (attempt === adminLoginAttempt && adminPanel.open) status.textContent = error.message || '無法驗證權杖，請稍後再試。';
  } finally {
    if (attempt === adminLoginAttempt) adminLoginButton.disabled = false;
  }
};
$('admin-logout').onclick = () => {
  adminToken = '';
  tokenInput.value = '';
  $('admin-login-status').textContent = '已登出。';
  updateAdminView();
  adminPanel.close();
};

const sharedApi = FLOWER_API + '/contents/flower-shared-data.json';
const emptyShared = () => ({version:1, records:[], replacedFriends:[], flowerRenames:new Map(), flowerGrades:new Map(), stockCorrections:[], flowerAddedOrder:[], reportFeaturedFlowers:null, updateHistory:[]});
let sharedData = emptyShared();
const seedRecords = [
  ...seed.friends.map(friend => ({friend, flower:''})),
  ...Object.entries(seed.flowers).flatMap(([flower, data]) =>
    data.owners.map(friend => ({friend, flower}))),
];

function effectiveRecords(data, local, extra = []) {
  const replaced = new Set(data.replacedFriends);
  const fallback = (row) => !replaced.has(exact(row.friend));
  const records = combinedRecords(seedRecords.filter(fallback), data.records, local.filter(fallback), extra);
  return combinedRecords(records.map(row => ({...row, flower:flowerAlias(row.flower, data.flowerRenames)})));
}

function applyFlowerRename(data, records, {oldName, newName}) {
  if (flowerAlias(oldName, data.flowerRenames) !== oldName ||
      (!Object.keys(seed.flowers).some(name => flowerAlias(name, data.flowerRenames) === oldName) &&
       !records.some(row => row.flower === oldName) &&
       ![...data.flowerGrades.keys(), ...customFlowerNames].some(name => flowerAlias(name, data.flowerRenames) === oldName) &&
       ![...data.flowerRenames.values()].some(name => flowerAlias(name, data.flowerRenames) === oldName))) {
    throw new Error('原花名已變更，請重新查詢。');
  }
  const target = flowerAlias(newName, data.flowerRenames);
  const renames = new Map(data.flowerRenames);
  if (target === oldName) renames.delete(newName);
  renames.set(oldName, target === oldName ? newName : target);
  return renames;
}

function applyFriendEdit(records, replacedFriends, {friend, newName, flower}) {
  if (!records.some(row => row.friend === friend)) {
    throw new Error('這位好友已被移除或改名，請重新選擇。');
  }
  if (newName && records.some(row => row.friend === newName)) {
    throw new Error('這個名字已經有人使用，請換一個名稱。');
  }
  replacedFriends.add(friend);
  if (newName) {
    replacedFriends.add(newName);
    return records.map(row => row.friend === friend ? {...row, friend:newName} : row);
  }
  if (flower) {
    return combinedRecords(records.filter(row => row.friend !== friend || row.flower !== flower),
      [{friend, flower:''}]);
  }
  return records.filter(row => row.friend !== friend);
}
let sharedRevision = 0;
let sharedWriting = false;
// Confirmed direct additions remain visible while GitHub's public raw copy catches up.
// Never store these in localStorage: an administrator can still remove them normally.
const awaitingPublicRecords = new Map();
const awaitingUpdateHistory = new Map();
function normalizeUpdateHistory(value,now=Date.now()) {
  if(!Array.isArray(value))return [];
  const unique=new Map();
  for(const item of value){
    if(!item||typeof item.id!=='string'||!item.id||item.id.length>100||
       !Number.isSafeInteger(item.at)||item.at<now-31*86400000||item.at>now+86400000||
       typeof item.friend!=='string'||!item.friend.trim()||item.friend.length>80||
       !Array.isArray(item.flowers)||!item.flowers.length||item.flowers.length>1000||
       item.flowers.some(name=>typeof name!=='string'||!name.trim()||name.length>80))continue;
    unique.set(item.id,{id:item.id,at:item.at,friend:exact(item.friend),flowers:[...new Set(item.flowers.map(exact))],source:item.source==='admin'?'admin':'direct'});
  }
  return [...unique.values()].sort((a,b)=>b.at-a.at).slice(0,3000);
}
function makeAdminUpdateHistory(before,after) {
  const held=new Set(effectiveRecords(before,[]).map(row=>JSON.stringify([row.friend,row.flower])));
  const byFriend=new Map();
  for(const row of effectiveRecords(after,[])){
    if(!row.flower||held.has(JSON.stringify([row.friend,row.flower])))continue;
    if(!byFriend.has(row.friend))byFriend.set(row.friend,[]);
    byFriend.get(row.friend).push(row.flower);
  }
  const now=Date.now();
  return [...byFriend].map(([friend,flowers])=>({id:crypto.randomUUID(),at:now,friend,flowers:[...new Set(flowers)],source:'admin'}));
}
function applyConfirmedPublicRecords(records,history=[]) {
  if(!Array.isArray(records)||records.some(row=>typeof row?.friend!=='string'||!row.friend.trim()||typeof row.flower!=='string'||!row.flower.trim()))throw Error('更新結果格式異常。');
  const until=Date.now()+5*60*1000;
  for(const row of records)awaitingPublicRecords.set(JSON.stringify([exact(row.friend),exact(row.flower)]),{row,until});
  const entries=normalizeUpdateHistory(history);
  for(const row of entries)awaitingUpdateHistory.set(row.id,{row,until});
  sharedRevision++;
  sharedData={...sharedData,records:combinedRecords(sharedData.records,records),
    updateHistory:normalizeUpdateHistory([...(sharedData.updateHistory||[]),...entries])};
  load();
}
function reconcilePublicRecords(data) {
  let merged=data;
  if(awaitingPublicRecords.size){
    const remoteKeys=new Set(effectiveRecords(data,[]).map(row=>JSON.stringify([row.friend,row.flower])));
    const missing=[];
    for(const [id,entry] of awaitingPublicRecords){
      if(remoteKeys.has(id)||Date.now()>=entry.until)awaitingPublicRecords.delete(id);
      else missing.push(entry.row);
    }
    if(missing.length)merged={...merged,records:combinedRecords(data.records,missing)};
  }
  if(awaitingUpdateHistory.size){
    const remoteIds=new Set((data.updateHistory||[]).map(row=>row.id));
    const missing=[];
    for(const [id,entry] of awaitingUpdateHistory){
      if(remoteIds.has(id)||Date.now()>=entry.until)awaitingUpdateHistory.delete(id);
      else missing.push(entry.row);
    }
    if(missing.length)merged={...merged,updateHistory:normalizeUpdateHistory([...(data.updateHistory||[]),...missing])};
  }
  return merged;
}

function combinedRecords(...sources) {
  const records = new Map();
  for (const source of sources) {
    for (const row of source) {
      const normalized = {friend:exact(row.friend),flower:exact(row.flower)};
      records.set(JSON.stringify([normalized.friend,normalized.flower]),normalized);
    }
  }
  return [...records.values()];
}

function parseShared(data) {
  if (data?.version !== 1 || !Array.isArray(data.records) ||
      data.records.some(row => typeof row?.friend !== 'string' ||
        !row.friend.trim() || row.friend.length > 80 ||
        typeof row.flower !== 'string' || row.flower.length > 80)) {
    throw new Error('共用資料的格式有誤。');
  }
  const replacedFriends = data.replacedFriends ?? [];
  if (!Array.isArray(replacedFriends) ||
      replacedFriends.some(name => typeof name !== 'string' || !name.trim() || name.length > 80)) {
    throw new Error('共用資料的格式有誤。');
  }
  const entries = data.flowerRenames ?? [];
  if (!Array.isArray(entries) || entries.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
      pair.some(name => typeof name !== 'string' || !name.trim() || name.length > 80))) {
    throw new Error('共用花名的格式有誤。');
  }
  const flowerRenames = new Map(entries.map(pair => pair.map(exact)));
  const grades = data.flowerGrades ?? [];
  if (!Array.isArray(grades) || grades.some(pair => !Array.isArray(pair) || pair.length !== 2 ||
      typeof pair[0] !== 'string' || !pair[0].trim() || pair[0].length > 80 ||
      (pair[1] !== '' && !flowerGradeOrder.has(pair[1])))) {
    throw new Error('共用花種品級的格式有誤。');
  }
  const flowerGrades = new Map(grades.map(([name, grade]) => [exact(name), grade === '普品' ? '普通' : grade]));
  const stockCorrections = data.stockCorrections ?? [];
  if (!Array.isArray(stockCorrections) || stockCorrections.length > 500 ||
      stockCorrections.some(entry => !Array.isArray(entry) || entry.length !== 3 ||
        typeof entry[0] !== 'string' || !entry[0].trim() || entry[0].length > 80 ||
        (entry[1] !== '' && !flowerGradeOrder.has(entry[1])) ||
        typeof entry[2] !== 'string' || !/^[A-Za-z0-9+/]{512}$/.test(entry[2]))) {
    throw new Error('共用辨識修正的格式有誤。');
  }
  // Older shared files have neither optional field. Ignore malformed optional metadata
  // instead of making the original flower collection unreadable.
  const safeNames=(value,max)=>Array.isArray(value)?[...new Set(value.filter(name=>typeof name==='string'&&name.trim()&&name.length<=80).map(exact))].slice(0,max):[];
  const flowerAddedOrder=safeNames(data.flowerAddedOrder,10000);
  const reportFeaturedFlowers=Array.isArray(data.reportFeaturedFlowers)?safeNames(data.reportFeaturedFlowers,60):null;
  return {version:1, records:data.records, replacedFriends:replacedFriends.map(exact), flowerRenames, flowerGrades, stockCorrections, flowerAddedOrder, reportFeaturedFlowers, updateHistory:normalizeUpdateHistory(data.updateHistory)};
}

async function refreshShared() {
  if (sharedWriting) return;
  const revision = sharedRevision;
  try {
    const response = await fetch(FLOWER_RAW + 'flower-shared-data.json?t=' + Math.floor(Date.now() / 60000),
      {cache:'no-store', signal:AbortSignal.timeout(12000)});
    if (revision !== sharedRevision || sharedWriting) return;
    if (response.status === 404) {
      $('shared-status').textContent = '共用花冊等待管理者首次發布。';
      return;
    }
    if (!response.ok) throw new Error();
    const snapshot = parseShared(await response.json());
    if (revision !== sharedRevision || sharedWriting) return;
    const data = reconcilePublicRecords(snapshot);
    if (serializeShared(data) !== serializeShared(sharedData)) {
      sharedData = data;
      load();
      if (!$('review').hidden) classify();
    }
    $('shared-status').textContent = '已載入共用花冊。';
  } catch {
    $('shared-status').textContent = '暫時無法讀取共用花冊，稍後會再試。';
  }
}

// Prior snapshots do not have exact creation dates. Seed flowers are the old baseline;
// shared records and grade entries retain their order of first appearance. Once a
// new version is published, retain a stable separate insertion order for new names.
function catalogAddedOrder(data){
  const normalize=name=>flowerAlias(name,data.flowerRenames);
  const base=new Set(Object.keys(seed.flowers).map(normalize));
  const gradeNames=[...data.flowerGrades.keys()].map(normalize);
  const graded=new Set(gradeNames);
  const recordNames=[...new Set(data.records.map(row=>row.flower).filter(Boolean).map(normalize))];
  const renamed=[...data.flowerRenames.values()].map(normalize);
  const present=new Set([...recordNames,...gradeNames,...renamed]);
  const legacy=[...recordNames.filter(name=>!graded.has(name)),...gradeNames,...renamed];
  return [...new Set([...(data.flowerAddedOrder||[]).map(normalize),...legacy])]
    .filter(name=>name&&!base.has(name)&&present.has(name));
}
// Recall flowers are explicitly chosen by the administrator. The independent
// catalog insertion order automatically supplies newly recorded flower types.
function reportQuickFlowerLists(){
  const featured=[...new Set((sharedData.reportFeaturedFlowers??[]).map(canonical))]
    .filter(name=>flowers.has(name));
  const featuredSet=new Set(featured);
  const recent=catalogAddedOrder(sharedData).reverse().filter(name=>flowers.has(name)&&!featuredSet.has(name)).slice(0,5);
  return {featured,recent};
}
const recallSearch=$('report-recall-search');
const recallSelection=new Set();
let recallDirty=false,recallSaving=false;
function renderRecallPicker(){
  const active=$('report-featured-panel').open;
  const term=key(recallSearch.value);
  const results=$('report-recall-results'),selectedBox=$('report-recall-selected');
  const saved=reportQuickFlowerLists().featured.length;
  $('report-recall-saved-count').textContent=saved?'（'+saved+'）':'';
  if(!active)return;
  const choices=term?[...flowers.keys()].filter(name=>flowerMatches(name,term)).sort((a,b)=>{
    const x=key(a),y=key(b);
    return Number(y===term)-Number(x===term)||Number(y.startsWith(term))-Number(x.startsWith(term))||byName(a,b);
  }):[];
  results.replaceChildren();
  if(!term)results.append(make('small','輸入關鍵字搜尋花冊中的花種。','friend-update-help'));
  else if(!choices.length)results.append(make('small','找不到符合的花種。','friend-update-help'));
  for(const name of choices){
    const chosen=recallSelection.has(name);
    const button=make('button',(chosen?'✓ ':'＋ ')+name,'report-recall-choice');button.type='button';
    button.setAttribute('aria-pressed',String(chosen));button.disabled=recallSaving||(!chosen&&recallSelection.size>=60);
    button.onclick=()=>{if(button.disabled)return;if(chosen)recallSelection.delete(name);else recallSelection.add(name);recallDirty=true;renderRecallPicker();};
    results.append(button);
  }
  selectedBox.replaceChildren(...[...recallSelection].map(name=>{
    const button=make('button',name+' ×','report-recall-chip');button.type='button';button.disabled=recallSaving;
    button.setAttribute('aria-label','移除活動/召回花種 '+name);
    button.onclick=()=>{if(recallSaving)return;recallSelection.delete(name);recallDirty=true;renderRecallPicker();};return button;
  }));
  if(!recallSelection.size)selectedBox.append(make('small','尚未勾選活動/召回花種。','friend-update-help'));
  $('report-recall-count').textContent=String(recallSelection.size);
  $('report-recall-clear').hidden=!recallSelection.size;
  $('report-recall-clear').disabled=recallSaving;
  recallSearch.disabled=recallSaving;
  $('report-featured-save').disabled=!recallDirty||recallSaving;
}
function refreshRecallPicker(){
  if(!recallDirty&&!recallSaving){
    recallSelection.clear();
    reportQuickFlowerLists().featured.forEach(name=>recallSelection.add(name));
  }
  renderRecallPicker();
}
recallSearch.addEventListener('input',event=>{if(!event.isComposing)renderRecallPicker();});
recallSearch.addEventListener('compositionend',renderRecallPicker);
$('report-recall-clear').onclick=()=>{
  if(recallSaving||!recallSelection.size)return;
  recallSelection.clear();recallDirty=true;renderRecallPicker();
};
$('report-featured-panel').addEventListener('toggle',refreshRecallPicker);
document.addEventListener('flower-collection-updated',refreshRecallPicker);
document.addEventListener('flower-admin-updated',()=>{
  if(!adminToken){recallDirty=false;recallSearch.value='';refreshRecallPicker();$('report-featured-status').textContent='';}
});
$('report-featured-save').onclick=async()=>{
  if(!adminToken||saving||sharedWriting||recallSaving||!recallDirty)return;
  const status=$('report-featured-status');
  const names=[...new Set([...recallSelection].map(canonical))];
  if(names.length>60){status.textContent='最多設定 60 朵活動/召回花種。';return;}
  const unknown=names.filter(name=>!flowers.has(name));
  if(unknown.length){status.textContent='花冊尚未收錄：'+unknown.join('、')+'。請移除或修正。';return;}
  recallSaving=true;renderRecallPicker();status.textContent='正在發布…';
  try{
    await publishRecords([],{reportFeaturedFlowers:names});
    recallDirty=false;recallSearch.value='';load();status.textContent='已更新所有好友的活動/召回清單。';
  }catch(error){status.textContent=error.message||'無法儲存，請重試。';}
  finally{recallSaving=false;refreshRecallPicker();}
};
function serializeShared(data) {
  return JSON.stringify({...data, flowerRenames:[...data.flowerRenames], flowerGrades:[...data.flowerGrades]});
}
function encodeShared(data) {
  const bytes = new TextEncoder().encode(serializeShared(data));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// Restore only history from the verified 2026-12-29 recovery commit.
// Read and write the latest live JSON, using its current SHA and retaining all
// other fields byte-for-value. Never roll the collection back to an old file.
const HISTORY_RECOVERY_REF = '6809173a6f3a1c7ff8c79809ea65dcd2f9e9cee1';
async function readHistoryRecoveryFile(ref, headers) {
  const response = await fetch(sharedApi + '?ref=' + encodeURIComponent(ref), {
    headers, cache:'no-store', signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error('無法讀取花冊版本（' + response.status + '），請確認權杖與連線。');
  const file = await response.json();
  if (!/^[a-f0-9]{40}$/i.test(file.sha || '')) throw Error('無法確認花冊版本，未進行任何修改。');
  let content = file.content;
  if (typeof content !== 'string' || !content || file.encoding !== 'base64') {
    const blob = await fetch(FLOWER_API + '/git/blobs/' + file.sha, {
      headers, cache:'no-store', signal:AbortSignal.timeout(15000)
    });
    if (!blob.ok) throw Error('無法讀取花冊檔案。');
    const body = await blob.json();
    if (typeof body.content !== 'string' || body.encoding !== 'base64') throw Error('共用花冊格式不正確。');
    content = body.content;
  }
  const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g,'')), c => c.charCodeAt(0))));
  parseShared(data);
  return {sha:file.sha, data};
}
function mergeRecoveredHistory(current, recovered, now=Date.now()) {
  const existing = normalizeUpdateHistory(current.updateHistory, now);
  const ids = new Set(existing.map(row=>row.id));
  const missing = normalizeUpdateHistory(recovered.updateHistory, now).filter(row=>!ids.has(row.id));
  const history = normalizeUpdateHistory([...existing,...missing],now);
  const retained = new Set(history.map(row=>row.id));
  return {data:{...current,updateHistory:history}, added:missing.filter(row=>retained.has(row.id))};
}
async function restoreLostHistory() {
  const token=adminToken;
  if(!token)throw Error('請先登入管理員。');
  if(sharedWriting)throw Error('正在發布資料，請稍後再試。');
  sharedWriting=true;
  const publishButton=$('publish-shared');
  publishButton.disabled=true;
  const headers={Authorization:'Bearer '+token, Accept:'application/vnd.github+json'};
  try {
    const recovered=await readHistoryRecoveryFile(HISTORY_RECOVERY_REF,headers);
    for(let attempt=0;attempt<3;attempt++){
      if(adminToken!==token)throw Error('已登出，停止恢復。');
      const current=await readHistoryRecoveryFile('main',headers);
      const {data,added}=mergeRecoveredHistory(current.data,recovered.data);
      if(adminToken!==token)throw Error('已登出，停止恢復。');
      if(added.length){
        const bytes=new TextEncoder().encode(JSON.stringify(data));
        let binary='';
        for(const byte of bytes)binary+=String.fromCharCode(byte);
        const response=await fetch(sharedApi,{
          method:'PUT',headers:{...headers,'Content-Type':'application/json'},
          signal:AbortSignal.timeout(20000),
          body:JSON.stringify({message:'Restore missing flower update history',branch:'main',sha:current.sha,content:btoa(binary)})
        });
        if([409,422].includes(response.status))continue;
        if(!response.ok)throw Error('GitHub 儲存失敗（'+response.status+'）。請確認 Contents 的 Read and write 權限。');
      }
      sharedRevision++;
      const until=Date.now()+5*60*1000;
      for(const row of added)awaitingUpdateHistory.set(row.id,{row,until});
      sharedData=reconcilePublicRecords(parseShared(added.length?data:current.data));
      $('shared-status').textContent='已載入共用花冊。';
      load();
      return added.length;
    }
    throw Error('目前有其他人同時更新，請稍後重試；不會覆蓋對方的花冊。');
  }finally{
    sharedWriting=false;
    publishButton.disabled=false;
  }
}

async function publishRecords(extra = [], edit) {
  const token = adminToken;
  if (!token) throw new Error('請先使用 GitHub 更新權杖登入。');
  if (sharedWriting) throw new Error('正在發布，請稍候。');
  sharedWriting = true;
  const publishButton = $('publish-shared');
  publishButton.disabled = true;
  const headers = {Authorization:'Bearer ' + token, Accept:'application/vnd.github+json'};
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = await fetch(sharedApi + '?ref=main', {headers,cache:'no-store',signal:AbortSignal.timeout(15000)});
      let remote = emptyShared();
      let sha;
      if (current.ok) {
        const file = await current.json();
        sha = file.sha;
        let content=file.content;
        if(typeof content!=='string'||!content){
          if(!/^[a-f0-9]{40}$/i.test(sha||''))throw Error('無法讀取共用花冊內容。');
          const blob=await fetch(FLOWER_API+'/git/blobs/'+sha,{headers,cache:'no-store',signal:AbortSignal.timeout(15000)});
          if(!blob.ok)throw Error('無法讀取共用花冊內容。');
          const body=await blob.json();
          content=body.content;
          if(typeof content!=='string'||body.encoding!=='base64')throw Error('共用花冊內容格式有誤。');
        }
        const binary = atob(content.replace(/\s/g,''));
        remote = parseShared(JSON.parse(new TextDecoder().decode(Uint8Array.from(binary,c => c.charCodeAt(0)))));
      } else if (current.status !== 404) {
        throw new Error('無法讀取 GitHub 資料，請確認權杖和 repo 權限。');
      }
      const replacedFriends = new Set(remote.replacedFriends);
      const metadataOnly = !edit?.oldName && (edit?.cardName || edit?.mergeStockCorrections || Array.isArray(edit?.reportFeaturedFlowers));
      let records = metadataOnly ? remote.records : effectiveRecords(remote, readRecords(), extra);
      const flowerRenames = edit?.oldName ? applyFlowerRename(remote, records, edit) : remote.flowerRenames;
      if (edit?.friend) {
        records = applyFriendEdit(records, replacedFriends,
          {...edit, flower:edit.flower && flowerAlias(edit.flower, flowerRenames)});
      }
      const flowerGrades = new Map(remote.flowerGrades);
      if (edit?.cardName) {
        const name = flowerAlias(edit.cardName, flowerRenames);
        for (const previousName of flowerGrades.keys()) {
          if (flowerAlias(previousName, flowerRenames) === name) flowerGrades.delete(previousName);
        }
        flowerGrades.set(name, edit.grade);
      }
      const stockCorrections = edit?.mergeStockCorrections
        ? edit.mergeStockCorrections(remote.stockCorrections)
        : remote.stockCorrections;
      const reportFeaturedFlowers=Array.isArray(edit?.reportFeaturedFlowers)?edit.reportFeaturedFlowers:remote.reportFeaturedFlowers;
      const normalizedFeatured=reportFeaturedFlowers===null?null:
        [...new Set(reportFeaturedFlowers.map(name=>flowerAlias(name,flowerRenames)))];
      const data = {version:1, records, replacedFriends:[...replacedFriends], flowerRenames, flowerGrades, stockCorrections,
        flowerAddedOrder:catalogAddedOrder(remote),reportFeaturedFlowers:normalizedFeatured,updateHistory:remote.updateHistory||[]};
      if (edit?.oldName) data.records = effectiveRecords(data, []);
      data.flowerAddedOrder=catalogAddedOrder(data);
      const additions=metadataOnly||edit?.oldName||edit?.friend?[]:makeAdminUpdateHistory(remote,data);
      data.updateHistory=normalizeUpdateHistory([...additions,...data.updateHistory]);
      const response = await fetch(sharedApi, {
        method:'PUT',
        headers:{...headers,'Content-Type':'application/json'},
        signal:AbortSignal.timeout(20000),
        body:JSON.stringify({message:edit?.mergeStockCorrections ? 'Update shared flower recognition' : 'Update shared flower inventory',
          branch:'main',sha,content:encodeShared(data)}),
      });
      if (response.ok) {
        sharedRevision++;
        awaitingPublicRecords.clear();
        awaitingUpdateHistory.clear();
        sharedData = data;
        $('shared-status').textContent = '已發布共用花冊。';
        return;
      }
      if (attempt === 0 && [409,422].includes(response.status)) continue;
      throw new Error('GitHub 儲存失敗（' + response.status + '）。請確認權杖有 Contents 的 Read and write 權限。');
    }
  } finally {
    sharedWriting = false;
    publishButton.disabled = false;
  }
}

$('publish-shared').onclick = async () => {
  const status = $('shared-admin-status');
  status.textContent = '正在發布…';
  try {
    await publishRecords();
    load('已發布目前的好友資料。');
    if (!$('review').hidden) classify();
    status.textContent = '發布完成。';
  } catch (error) {
    status.textContent = error.message || '發布失敗，請重試。';
  }
};
load();
const initialSharedLoad = (async () => {
  const revision = sharedRevision;
  try {
    const snapshot = await fetch('./flower-shared-data.json', {cache:'no-store', signal:AbortSignal.timeout(10000)});
    if (snapshot.ok && revision === sharedRevision && !sharedWriting) {
      const data = parseShared(await snapshot.json());
      if (revision === sharedRevision && !sharedWriting) {
        sharedData = data;
        load();
      }
    }
  } catch { /* Continue with the new repository's live copy. */ }
  await refreshShared();
})();
setInterval(() => { if (!document.hidden) refreshShared(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshShared(); });

// Measure the docking threshold only when layout changes. During normal
// scrolling, merely compare scrollY against the cached threshold; position and
// dimensions are never rewritten on each scroll frame.
(function initCatalogDock() {
  const catalog = $('catalog');
  const slot = $('catalog-tools-slot');
  const tools = $('catalog-tools');
  if (!catalog || !slot || !tools) return;
  let docked = false, pinAt = Infinity, height = 0, pending = false;

  function updateDock() {
    const next = !catalog.hidden && window.scrollY >= pinAt;
    if (next === docked) return;
    if (next) {
      slot.style.height = height + 'px';
      tools.classList.add('is-docked');
    } else {
      tools.classList.remove('is-docked');
      slot.style.height = '';
    }
    docked = next;
  }
  function measure() {
    if (catalog.hidden || !slot.getClientRects().length) {
      pinAt = Infinity;
      updateDock();
      return;
    }
    const rect = slot.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(slot).getPropertyValue('--catalog-top-inset')) || 0;
    pinAt = rect.top + window.scrollY - inset;
    height = tools.getBoundingClientRect().height;
    if (docked && slot.style.height !== height + 'px') slot.style.height = height + 'px';
    updateDock();
  }
  function scheduleMeasure() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      measure();
    });
  }
  window.addEventListener('scroll', updateDock, {passive:true});
  window.addEventListener('resize', scheduleMeasure, {passive:true});
  window.addEventListener('load', scheduleMeasure, {once:true});
  if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleMeasure, {passive:true});
  for (const event of ['flower-collection-updated', 'flower-catalog-updated', 'flower-query-mode-updated']) {
    document.addEventListener(event, scheduleMeasure);
  }
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(tools);
    observer.observe(slot);
    const main = catalog.closest('main');
    if (main) observer.observe(main);
  }
  // Also reconcile after asynchronous viewport intersection changes, including
  // fast touch scrolling that skips the toolbar's initial position.
  if (typeof IntersectionObserver === 'function') {
    new IntersectionObserver(scheduleMeasure).observe(slot);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleMeasure);
  scheduleMeasure();
})();
