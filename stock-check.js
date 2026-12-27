(() => {
  'use strict';
  const open = $('stock-open');
  const dialog = $('stock-dialog');
  const files = $('stock-file');
  const rows = $('stock-rows');
  const status = $('stock-status');
  const results = $('stock-results');
  const compareFriend = $('stock-friend');
  const editor = $('stock-edit-dialog');
  const editName = $('stock-edit-name');
  const editImage = $('stock-edit-image');
  const editCandidates = $('stock-edit-candidates');
  const publishCorrections = $('stock-publish-corrections');
  const publishStatus = $('stock-publish-status');
  const importCorrections = $('stock-import-corrections');
  const correctionsFile = $('stock-corrections-file');
  const submitCorrections = $('stock-submit-corrections');
  const publicEndpoint = typeof FLOWER_PUBLIC_CORRECTIONS_URL === 'string'
    && /^https:\/\//.test(FLOWER_PUBLIC_CORRECTIONS_URL)
      ? FLOWER_PUBLIC_CORRECTIONS_URL.replace(/\/+$/, '') + '/corrections' : '';
  let decodedPublicCorrections=[];
  let publicLoad=null;
  let publicSubmitting=false;
  const rowSamples = new WeakMap();
  const pendingDrafts = new WeakMap();
  const pendingInputs = new WeakMap();
  const correctionKey = 'flower-stock-corrections-v1';
  let corrections;
  let editingRows = [];
  let rowId = 0;
  let references;
  let revision = 0;
  const width = 706;
  const height = 1536;
  const pitch = 129;

  function refreshCompareFriends() {
    selectOptions(compareFriend,friends);
    compareFriend.disabled=files.disabled || !rows.children.length;
  }
  document.addEventListener('flower-collection-updated', () => {
    refreshCompareFriends();
    if (!dialog.hidden && rows.children.length) showMatches();
  });

  open.onclick = () => {
    show('stock');
    refreshCompareFriends();
    if (rows.children.length) showMatches();
    if (publicEndpoint) loadPublicCorrections();
    dialog.scrollIntoView({behavior:'smooth', block:'start'});
  };
  compareFriend.onchange = () => {
    closeEditor();
    showMatches();
  };

  function closeEditor() {
    if (editor.open) editor.close();
    editingRows = [];
  }

  editor.addEventListener('cancel', () => { editingRows = []; });
  editor.addEventListener('close', () => { editingRows = []; });

  function addRow(tile, {candidates=[], confirmed='', provisional='', sample} = {}, destination=rows) {
    const row = make('div', undefined, 'stock-row');
    if (sample) rowSamples.set(row,sample);
    const picture = tile ? make('img') : make('span');
    if (tile) {
      picture.src = tile.toDataURL();
      picture.alt = '倉庫花朵小圖';
    }
    const name = make('input');
    if (provisional) row.dataset.provisional=provisional;
    name.placeholder = provisional && !confirmed ? '暫判：'+provisional : '選花名或自行輸入';
    const list = make('datalist');
    list.id = 'stock-names-' + ++rowId;
    list.append(...candidates.map(candidate => new Option(candidate)));
    name.setAttribute('list', list.id);
    name.value = confirmed;
    const label = make('label', '花名');
    label.append(name);
    row.append(picture, label, list);
    destination.append(row);
    return name;
  }
  $('stock-add').onclick = () => {
    const input=addRow();
    showMatches();
    const reviewInput=pendingInputs.get(input.closest('.stock-row'));
    if (reviewInput) {
      reviewInput.closest('details').open=true;
      reviewInput.scrollIntoView({behavior:'smooth',block:'center'});
      reviewInput.focus({preventScroll:true});
    }
  };

  function editMatch(name, thumbnail, sourceRows) {
    if (files.disabled) return;
    editingRows=sourceRows;
    editName.value=name;
    editName.setCustomValidity('');
    editImage.hidden=!thumbnail;
    if (thumbnail) editImage.src=thumbnail;
    else editImage.removeAttribute('src');
    const suggestions=new Set(sourceRows.flatMap(row =>
      [...row.querySelectorAll('option')].map(option => option.value)
    ));
    editCandidates.parentElement.hidden=!suggestions.size;
    editCandidates.replaceChildren(new Option('選擇候選花名',''),
      ...[...suggestions].map(name => new Option(name,name)));
    for (const flowerName of flowers.keys()) suggestions.add(flowerName);
    $('stock-edit-names').replaceChildren(...[...suggestions].map(name => new Option(name)));
    $('stock-edit-note').textContent=sourceRows.length>1
      ? '這個結果合併了 '+sourceRows.length+' 格，編輯會套用到這些格子。'
      : rowSamples.has(sourceRows[0])
        ? '儲存後會加入待上傳修正，可分享辨識結果給其他使用者。'
        : '這裡只編輯本次比對的結果。';
    if (!editor.open) editor.showModal();
    // Focus the non-input heading so opening the editor does not summon iOS's keyboard.
    $('stock-edit-title').focus({preventScroll:true});
  }

  editName.addEventListener('input', () => editName.setCustomValidity(''));
  editCandidates.onchange = () => {
    if (!editCandidates.value) return;
    editName.value=editCandidates.value;
    editName.setCustomValidity('');
  };
  $('stock-edit-form').onsubmit = event => {
    event.preventDefault();
    const name=canonical(editName.value);
    if (!flowers.has(name)) {
      editName.setCustomValidity('找不到這個花名，請輸入圖鑑中的名稱。');
      editName.reportValidity();
      return;
    }
    for (const row of editingRows) row.querySelector('input').value=name;
    const sample=editingRows.length===1 ? rowSamples.get(editingRows[0]) : undefined;
    if (sample) rememberCorrection(name,sample);
    closeEditor();
    const message=!compareFriend.value || flowers.get(name).owners.has(compareFriend.value)
      ? '花名已更正為「'+name+'」。'
      : '已更正為「'+name+'」。這位好友的花冊沒有這朵花，因此已移出結果。';
    showMatches(message+(sample ? ' 已加入待發布修正。' : ''));
    if (!dialog.hidden) results.scrollIntoView({behavior:'smooth',block:'nearest'});
  };
  $('stock-edit-remove').onclick = () => {
    for (const row of editingRows) row.remove();
    closeEditor();
    showMatches('已從這次比對移除。');
    if (!dialog.hidden) results.scrollIntoView({behavior:'smooth',block:'nearest'});
  };
  $('stock-edit-cancel').onclick = () => closeEditor();

  function crop(source, x, y, w, h, scale = 1) {
    const canvas = make('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    canvas.getContext('2d').drawImage(source, x, y, w, h, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  const thumbnailSize=36;
  const sampleGrid=12;

  function sampleCoordinates() {
    const points=[];
    for (let row=0;row<sampleGrid;row++) {
      for (let col=0;col<sampleGrid;col++) {
        // Ignore the lower-right corner where the warehouse draws the count.
        if (row>=8 && col>=8) continue;
        points.push([(col+.5)/sampleGrid,(row+.5)/sampleGrid]);
      }
    }
    return points;
  }

  const samplePoints=sampleCoordinates();
  const warehouseOffsets=samplePoints.map(([x,y]) =>
    (Math.floor((.12+y*.76)*thumbnailSize)*thumbnailSize+
      Math.floor((.12+x*.76)*thumbnailSize))*3
  );

  function readCorrections() {
    try {
      const saved=JSON.parse(localStorage.getItem(correctionKey));
      if (Array.isArray(saved)) {
        return saved.slice(0,120).filter(entry => Array.isArray(entry) &&
          typeof entry[0]==='string' && entry[0].trim() && entry[0].length<=80 &&
          (entry[1]==='' || flowerGradeOrder.has(entry[1])) &&
          typeof entry[2]==='string' && /^[A-Za-z0-9+/]{512}$/.test(entry[2]))
          .map(([name,grade,data]) => [name,grade,atob(data)]);
      }
    } catch { /* Recognition is still available when browser storage is disabled. */ }
    return [];
  }

  function correctionDistance(sample, reference) {
    let difference=0;
    for (let i=0;i<sample.length;i++) {
      difference+=Math.abs(sample.charCodeAt(i)-reference.charCodeAt(i));
    }
    return difference/sample.length;
  }

  function distinctCorrections(previous, newest) {
    return previous.filter(([,grade,reference]) => !newest.some(([,newGrade,sample]) =>
      (!grade || !newGrade || grade===newGrade) && correctionDistance(sample,reference)<=5
    ));
  }

  function encodeCorrections(entries) {
    return entries.map(([label,grade,colors]) => [label,grade,btoa(colors)]);
  }

  function persistCorrections() {
    try {
      localStorage.setItem(correctionKey,JSON.stringify(encodeCorrections(corrections)));
    } catch { /* Keep the pending corrections in this tab if browser storage is blocked. */ }
  }

  function updateCorrectionButton() {
    corrections ??= readCorrections();
    publishCorrections.hidden=!adminToken || !corrections.length;
    publishCorrections.textContent='發布辨識修正（'+corrections.length+'）';
    importCorrections.hidden=!adminToken;
    submitCorrections.hidden=!publicEndpoint;
    submitCorrections.disabled=!corrections.length || publicSubmitting;
    submitCorrections.textContent=publicSubmitting?'正在上傳…':'上傳辨識修正'+(corrections.length?'（'+corrections.length+'）':'');
    $('stock-contribution-hint').textContent=publicEndpoint
      ? '所有人都可上傳倉庫辨識修正。'
      : '公開同步尚未設定，修正會暫存於此裝置。';
    $('stock-corrections-list').hidden=!corrections.length;
    $('stock-corrections-items').replaceChildren(...corrections.map(entry=>{
      const item=make('li');
      const label=make('span',entry[0]+(entry[1]?' · '+(entry[1]==='普通'?'普品':entry[1]):''));
      const remove=make('button','移除');
      remove.type='button';
      remove.onclick=()=>{
        if (publicSubmitting || publishCorrections.disabled) return;
        corrections=corrections.filter(value=>value!==entry);
        persistCorrections();
        updateCorrectionButton();
      };
      item.append(label,remove);
      return item;
    }));
  }

  function rememberCorrection(name, {grade,colors}) {
    corrections ??= readCorrections();
    const newest=[[name,grade,colors]];
    corrections=[...newest,...distinctCorrections(corrections,newest)].slice(0,120);
    persistCorrections();
    updateCorrectionButton();
  }

  document.addEventListener('flower-admin-updated', updateCorrectionButton);
  updateCorrectionButton();

  function correctionFeedback(message) {
    publishStatus.hidden=false;
    publishStatus.textContent=message;
  }

  function decodePublicEntries(payload) {
    if (payload?.version!==1 || !Array.isArray(payload.corrections) || payload.corrections.length>500) {
      throw new Error('公開辨識資料格式不正確。');
    }
    return payload.corrections.filter(entry=>Array.isArray(entry) && entry.length===3 &&
      typeof entry[0]==='string' && entry[0].length<=80 && flowers.has(canonical(entry[0])) &&
      (entry[1]==='' || flowerGradeOrder.has(entry[1])) &&
      typeof entry[2]==='string' && /^[A-Za-z0-9+/]{512}$/.test(entry[2]))
      .map(([name,grade,sample])=>[canonical(name),grade,atob(sample)]);
  }
  function loadPublicCorrections(force=false) {
    if (!publicEndpoint) return Promise.resolve();
    if (publicLoad && !force) return publicLoad;
    publicLoad=(async()=>{
      try {
        await initialSharedLoad;
        const response=await fetch(publicEndpoint,{cache:'no-store',signal:AbortSignal.timeout(8000)});
        if (!response.ok) throw new Error();
        decodedPublicCorrections=decodePublicEntries(await response.json());
      } catch { /* The bundled and administrator corrections remain available. */ }
    })().finally(()=>{publicLoad=null;});
    return publicLoad;
  }
  submitCorrections.onclick=async()=>{
    if (!publicEndpoint || !corrections.length || publicSubmitting || publishCorrections.disabled) return;
    publicSubmitting=true;
    const pending=[...corrections];
    let uploaded=0, conflicts=0;
    updateCorrectionButton();
    correctionFeedback('正在上傳 '+pending.length+' 筆辨識修正，請稍候…');
    try {
      for (let start=0;start<pending.length;start+=20) {
        const batch=pending.slice(start,start+20);
        const response=await fetch(publicEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:1,corrections:encodeCorrections(batch)}),signal:AbortSignal.timeout(20000)});
        const body=await response.json();
        if (!response.ok) throw new Error(body.error||'公開修正上傳失敗。');
        if (!Array.isArray(body.accepted) || !Array.isArray(body.conflicts) || [...body.accepted,...body.conflicts].some(i=>!Number.isInteger(i)||i<0||i>=batch.length) ||
            new Set([...body.accepted,...body.conflicts]).size!==batch.length) throw new Error('提交回應不完整，請稍後再試。');
        const sent=new Set(body.accepted.map(index=>batch[index]));
        corrections=corrections.filter(entry=>!sent.has(entry));
        uploaded+=sent.size;
        conflicts+=body.conflicts.length;
        persistCorrections();
      }
      correctionFeedback('已同步 '+uploaded+' 筆辨識修正。'+(conflicts?' '+conflicts+' 筆與已上傳的結果不同，仍保留於本機，可由管理員確認。':''));
    } catch(error) {
      correctionFeedback((uploaded?'已完成 '+uploaded+' 筆，其餘保留。':'')+(error.message||'公開修正上傳失敗，請稍後再試。'));
    } finally {
      publicSubmitting=false;
      updateCorrectionButton();
      await loadPublicCorrections(true);
    }
  };

  importCorrections.onclick = () => {
    if (adminToken && !publicSubmitting && !publishCorrections.disabled) correctionsFile.click();
  };
  correctionsFile.onchange = async () => {
    const file=correctionsFile.files[0];
    correctionsFile.value='';
    if (!file || !adminToken) return;
    try {
      if (file.size>150000) throw new Error('修正檔過大。');
      const data=JSON.parse(await file.text());
      if (!adminToken) return;
      if (data?.format!=='flower-world-stock-corrections' || data.version!==1 ||
          !Array.isArray(data.corrections) || !data.corrections.length ||
          data.corrections.length>120) throw new Error('修正檔格式不正確。');
      const incoming=data.corrections.map(entry=>{
        if (!Array.isArray(entry) || entry.length!==3 ||
            typeof entry[0]!=='string' || !entry[0].trim() || entry[0].length>80 ||
            !(entry[1]==='' || flowerGradeOrder.has(entry[1])) ||
            typeof entry[2]!=='string' || !/^[A-Za-z0-9+/]{512}$/.test(entry[2])) {
          throw new Error('修正資料格式不正確，未匯入。');
        }
        const name=canonical(entry[0]);
        if (!flowers.has(name)) throw new Error('圖鑑沒有「'+entry[0]+'」，未匯入。');
        return [name,entry[1],atob(entry[2])];
      });
      const unique=[];
      for (const entry of incoming) {
        const rest=distinctCorrections(unique,[entry]);
        unique.splice(0,unique.length,entry,...rest);
      }
      const combined=[...unique,...distinctCorrections(corrections,unique)];
      if (combined.length>120) throw new Error('待發布修正超過 120 筆，請先發布目前修正，再匯入此檔。');
      corrections=combined;
      persistCorrections();
      updateCorrectionButton();
      correctionFeedback('已匯入 '+unique.length+' 筆修正至待發布清單，請確認後發布。');
    } catch(error) {
      correctionFeedback(error.message || '修正檔匯入失敗。');
    }
  };

  publishCorrections.onclick = async () => {
    if (!adminToken || publishCorrections.disabled || publicSubmitting || !corrections.length) return;
    const pending=[...corrections];
    const published=new Set(pending);
    publishCorrections.disabled=true;
    publishStatus.hidden=false;
    publishStatus.textContent='正在發布辨識修正…';
    try {
      await publishRecords([], {mergeStockCorrections: existing => {
        const decoded=existing.map(([name,grade,data]) => [name,grade,atob(data)]);
        return encodeCorrections([...pending,...distinctCorrections(decoded,pending)].slice(0,500));
      }});
      corrections=corrections.filter(entry => !published.has(entry));
      persistCorrections();
      publishStatus.textContent='辨識修正已發布，其他裝置載入最新共用資料後即可使用。';
    } catch (error) {
      publishStatus.textContent=error.message || '發布失敗，待發布的修正已保留。';
    } finally {
      publishCorrections.disabled=false;
      updateCorrectionButton();
    }
  };

  let loadedSharedCorrections;
  let decodedSharedCorrections=[];
  function rememberedFlower({grade,colors}) {
    corrections ??= readCorrections();
    if (loadedSharedCorrections!==sharedData.stockCorrections) {
      loadedSharedCorrections=sharedData.stockCorrections;
      decodedSharedCorrections=loadedSharedCorrections.map(([name,rank,data]) => [name,rank,atob(data)]);
    }
    return closestCorrection(corrections,grade,colors) || closestCorrection(decodedSharedCorrections,grade,colors) || closestCorrection(decodedPublicCorrections,grade,colors);
  }

  function closestCorrection(entries, grade, colors) {
    const distances=new Map();
    for (const [label,referenceGrade,reference] of entries) {
      const name=canonical(label);
      if (!flowers.has(name) || (grade && referenceGrade && grade!==referenceGrade)) continue;
      const distance=correctionDistance(colors,reference);
      distances.set(name,Math.min(distance,distances.get(name) ?? Infinity));
    }
    const [first,second]=[...distances].sort((a,b) => a[1]-b[1]);
    return first && first[1]<=9 && (second?.[1] ?? Infinity)-first[1]>=3 ? first[0] : '';
  }
  const templateOffsets=[];
  // The two screens position and scale the same flower slightly differently.
  for (const size of [.68,.76,.84,.92]) {
    for (const centerX of [.46,.5,.54]) {
      for (const centerY of [.46,.51,.56]) {
        templateOffsets.push(samplePoints.map(([x,y]) =>
          Math.floor((centerY+(y-.5)*size)*thumbnailSize)*thumbnailSize*3+
          Math.floor((centerX+(x-.5)*size)*thumbnailSize)*3
        ));
      }
    }
  }

  function warehouseGrade(pixels) {
    // Look at both top corners inside the frame, away from the flower and count.
    const cornerGrades=[6,25].map(left => {
      const votes=new Map();
      for (let y=5;y<=8;y++) {
        for (let x=left;x<left+5;x++) {
          const i=(y*thumbnailSize+x)*4;
          const [r,g,b]=[pixels[i],pixels[i+1],pixels[i+2]];
          let grade='';
          if (g>=195 && r>=150 && g-r>=12 && g-b>=18) grade='凡品';
          else if (b>=230 && g-r>=15 && b-g>=9) grade='普通';
          else if (b>=235 && r-g>=10 && b-r>=15) grade='珍品';
          else if (r>=235 && r-g>=25 && g-b>=28) grade='華品';
          if (grade) votes.set(grade,(votes.get(grade) ?? 0)+1);
        }
      }
      return [...votes].find(([,count]) => count>=14)?.[0] ?? '';
    });
    return cornerGrades[0]===cornerGrades[1] ? cornerGrades[0] : '';
  }

  function thumbnailDistance(samples, offsets, reference, limit=Infinity) {
    let distance=0;
    for (let i=0;i<samples.length && distance<limit;i++) {
      const {r,g,b,chroma,weight}=samples[i];
      const offset=offsets[i];
      const red=reference.charCodeAt(offset);
      const green=reference.charCodeAt(offset+1);
      const blue=reference.charCodeAt(offset+2);
      const spread=Math.max(red,green,blue)-Math.min(red,green,blue);
      distance+=weight*(.8/3*(Math.abs(r-red)+Math.abs(g-green)+Math.abs(b-blue))+.2*Math.abs(chroma-spread));
    }
    return distance;
  }

  function suggest(tile, {thumbnails,warehouse}) {
    const thumbnail=crop(tile,0,0,tile.width,tile.height,thumbnailSize/tile.width);
    const pixels=thumbnail.getContext('2d').getImageData(0,0,thumbnailSize,thumbnailSize).data;
    const grade=warehouseGrade(pixels);
    const samples=warehouseOffsets.map(offset => {
      const i=offset/3*4;
      const [r,g,b]=[pixels[i],pixels[i+1],pixels[i+2]];
      const low=Math.min(r,g,b);
      const chroma=Math.max(r,g,b)-low;
      return {r,g,b,chroma,weight:1+1.5*(chroma>39)+(low<170)};
    });
    const sample={grade,colors:samples.map(({r,g,b}) => String.fromCharCode(r,g,b)).join('')};
    const remembered=rememberedFlower(sample);
    const totalWeight=samples.reduce((sum,sample) => sum+sample.weight,0);
    const score=distance => distance/totalWeight*100/255;
    const scores=new Map();
    for (const [label,reference] of thumbnails) {
      const name=canonical(label);
      const flower=flowers.get(name);
      if (!flower) continue;
      let best=Infinity;
      for (const offsets of templateOffsets) {
        best=Math.min(best,thumbnailDistance(samples,offsets,reference,best));
      }
      // Color is a ranking clue. Keep a close visual match available for review
      // if the catalog grade is missing, different, or the border is misread.
      const penalty=grade && flower.grade!==grade ? (flower.grade ? 4 : 1) : 0;
      scores.set(name,Math.min(scores.get(name) ?? Infinity,score(best)+penalty));
    }
    const verifiedNames=new Set();
    for (const [label,verifiedGrade,reference] of warehouse) {
      const name=canonical(label);
      const flower=flowers.get(name);
      if (!flower || grade!==verifiedGrade || (flower.grade && flower.grade!==verifiedGrade)) continue;
      const distance=score(thumbnailDistance(samples,warehouseOffsets,reference));
      if (distance<=3.5) {
        verifiedNames.add(name);
        scores.set(name,Math.min(scores.get(name) ?? Infinity,distance));
      }
    }
    const ranked=[...scores].sort((a,b) => a[1]-b[1]);
    const [first,second]=ranked;
    // A candidate needs both a close match and a clear lead over other names.
    const confident=first?.[1]<=9 && second?.[1]-first[1]>=1.8;
    const gradeMatches=!grade || flowers.get(first?.[0])?.grade===grade;
    const automatic=first && ((confident && gradeMatches) ||
      (verifiedNames.has(first[0]) && (second?.[1] ?? Infinity)-first[1]>=1.8)) ? first[0] : '';
    const confirmed=remembered || automatic;
    const candidates=[...new Set([remembered,...ranked.map(([name]) => name)].filter(Boolean))].slice(0,10);
    const provisional=!confirmed && first?.[1]<=13 && second?.[1]-first[1]>=1.25 ? first[0] : '';
    return {confirmed,candidates,provisional,sample};
  }

  function readTiles(screen, edge) {
    const pixels = screen.getContext('2d').getImageData(0,0,screen.width,screen.height).data;
    function edgeDistance(x, y) {
      let distance=0, k=0;
      for (let dy=-4; dy<10; dy+=2) {
        for (const dx of [62,80,96,112,130]) {
          const offset = ((y+dy)*width+x+dx)*4;
          for (let channel=0; channel<3; channel++) distance += Math.abs(pixels[offset+channel]-edge[k][channel]);
          k++;
        }
      }
      return distance / (k*3);
    }
    // The warehouse grid scrolls vertically, so find its phase from card edges.
    let best = Infinity;
    let start = 0;
    for (let y=322; y<322+pitch; y++) {
      let score=0;
      for (let row=0; row<5; row++) score+=edgeDistance(0,y+row*pitch);
      if (score<best) {best=score;start=y;}
    }
    const useFrameContrast=best/5>20;
    function scanline(x,y) {
      let brightness=0;
      for (const dx of [66,80,94,108,122]) brightness+=pixels[(y*width+x+dx)*4+1];
      return brightness/5;
    }

    function rimContrast(x,y) {
      const rim=Math.min(scanline(x,y-1),scanline(x,y),scanline(x,y+1));
      return Math.min(scanline(x,y-3),scanline(x,y+3))-rim;
    }

    function frameStrength(x,top) {
      const upper=rimContrast(x,top);
      if (upper<25) return 0;
      // A full card has a second rim near its bottom. A clipped row above
      // can show one rim at the same grid phase without forming a card.
      let lower=0;
      for (let offset=108;offset<=115;offset++) lower=Math.max(lower,rimContrast(x,top+offset));
      return Math.min(upper,lower);
    }

    if (useFrameContrast) {
      let strongest=0;
      let strongestUpper=0;
      let fallbackStart=0;
      for (let y=322;y<322+pitch;y++) {
        let supportedRows=0;
        let score=0;
        let upperRows=0;
        let upperScore=0;
        for (let top=y;top+114<=1156;top+=pitch) {
          const strengths=[0,1,2,3,4].map(col => frameStrength(col*pitch,top)).sort((a,b) => a-b);
          const typical=strengths[2];
          const upper=[0,1,2,3,4].map(col => rimContrast(col*pitch,top)).sort((a,b) => a-b)[2];
          if (upper>=30) {
            upperRows++;
            upperScore+=upper;
          }
          if (typical>=20) {
            supportedRows++;
            score+=typical;
          }
        }
        if (supportedRows>=3 && score>strongest) {
          strongest=score;
          start=y;
        }
        if (upperRows>=3 && upperScore>strongestUpper) {
          strongestUpper=upperScore;
          fallbackStart=y;
        }
      }
      if (!strongest && strongestUpper) start=fallbackStart;
      if (!strongest && !strongestUpper) throw new Error('找不到鮮花倉庫格子。請上傳遊戲中「倉庫 → 鮮花」的完整直式截圖。');
    }
    const tiles = [];
    const lastRow=start+Math.floor((1156-114-start)/pitch)*pitch;
    for (let y=lastRow; y>=start; y-=pitch) {
      for (let col=4; col>=0; col--) {
        const x=col*pitch;
        if (!useFrameContrast && edgeDistance(x,y)>38) continue;
        const flower = crop(screen,x+51,y+15,86,79);
        const {data} = flower.getContext('2d').getImageData(0,0,86,79);
        // Empty slots have a uniform beige background.
        const color = [data[0],data[1],data[2]];
        let contrast = 0;
        for (let i=0; i<data.length; i+=4) {
          if (Math.abs(data[i]-color[0])+Math.abs(data[i+1]-color[1])+Math.abs(data[i+2]-color[2])>45) contrast++;
        }
        if (contrast < 100) continue;
        tiles.push(crop(screen,x+38,y,114,114));
      }
    }
    return tiles;
  }

  async function readScreenshot(file, edge) {
    const url=URL.createObjectURL(file);
    try {
      const image=new Image();
      image.src=url;
      await image.decode();
      if (Math.abs(image.naturalWidth/image.naturalHeight-width/height)>.025) {
        throw new Error('請使用完整的直式倉庫截圖。');
      }
      const screen=make('canvas');
      screen.width=width;
      // Grid cells scale with the screen width. Preserve their proportions on taller phones.
      screen.height=Math.round(image.naturalHeight*width/image.naturalWidth);
      screen.getContext('2d').drawImage(image,0,0,screen.width,screen.height);
      const tiles=readTiles(screen,edge);
      if (!tiles.length) throw new Error('截圖中沒有完整的花朵格子。');
      return tiles;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  files.onchange = async () => {
    const batch=[...files.files];
    if (!batch.length) return;
    closeEditor();
    const current=++revision;
    files.disabled=compareFriend.disabled=true;
    const add=$('stock-add');
    add.disabled=true;
    status.textContent='準備讀取 '+batch.length+' 張倉庫截圖…';
    try {
      references ??= fetch('./stock-refs.json?v=4').then(response => {
        if (!response.ok) throw new Error('無法載入花名參考資料。');
        return response.json();
      }).then(({edge,thumbnails,warehouse}) => {
        if (!Array.isArray(thumbnails) || !Array.isArray(warehouse)) throw new Error('花名參考資料版本不符，請重新整理後再試。');
        return {
          edge,
          thumbnails:thumbnails.map(([name,data]) => [name,atob(data)]),
          warehouse:warehouse.map(([name,grade,data]) => [name,grade,atob(data)]),
        };
      }).catch(error => {references=null;throw error;});
      const refs=await references;
      await initialSharedLoad;
      await loadPublicCorrections();
      const staged=document.createDocumentFragment();
      const failures=[];
      let scanned=0;
      for (const [index,file] of batch.entries()) {
        if (current!==revision) return;
        status.textContent='正在讀取第 '+(index+1)+' / '+batch.length+' 張截圖…';
        try {
          const tiles=await readScreenshot(file,refs.edge);
          if (current!==revision) return;
          const pictureRows=document.createDocumentFragment();
          for (const tile of tiles) addRow(tile,suggest(tile,refs),pictureRows);
          staged.append(pictureRows);
          scanned++;
        } catch (error) {
          if (current!==revision) return;
          failures.push(file.name+'（'+(error.message || '無法讀取')+'）');
        }
      }
      if (scanned) {
        rows.replaceChildren(staged);
        showMatches();
        // Recognition may finish while a different tab is active; do not jump away.
      }
      const completed=scanned ? '已讀取 '+scanned+' 張、'+rows.children.length+' 格。' : '這批截圖未能讀取。';
      status.textContent=completed+(failures.length ? ' 未讀取：'+failures.join('、')+'。' : '');
    } catch (error) {
      if (current===revision) status.textContent=error.message || '無法讀取截圖，請重新上傳。';
    } finally {
      if (current===revision) {
        files.value='';
        files.disabled=false;
        add.disabled=false;
        compareFriend.disabled=!rows.children.length;
      }
    }
  };

  async function copyResults(button, summary, lines) {
    const text=[...summary,...lines].join('\n');
    const feedback=button.parentElement.nextElementSibling;
    try {
      await navigator.clipboard.writeText(text);
      feedback.textContent='已拷貝比對清單。';
    } catch {
      const field=make('textarea');
      field.readOnly=true;
      field.rows=4;
      field.value=text;
      field.setAttribute('aria-label','比對清單文字');
      feedback.textContent='請選取並拷貝下方文字。';
      feedback.append(field);
      field.focus();
      field.select();
    }
  }

  async function renderResults(summary, lines, matches, wrap) {
    const canvas=make('canvas');
    const ctx=canvas.getContext('2d');
    const width=720;
    const inset=28;
    const columns=3;
    const gap=12;
    const tileWidth=(width-inset*2-gap*(columns-1))/columns;
    const pictureSize=112;
    const titleFont='bold 38px system-ui, sans-serif';
    const detailFont='28px system-ui, sans-serif';
    const nameFont='bold 25px system-ui, sans-serif';
    ctx.font=titleFont;
    const title=wrap(ctx,summary[0],width-inset*2);
    ctx.font=detailFont;
    const stats=summary.slice(1).flatMap(line => wrap(ctx,line,width-inset*2));
    ctx.font=nameFont;
    const items=await Promise.all(matches.map(async ([name,{thumbnail}]) => {
      let picture;
      if (thumbnail) {
        picture=new Image();
        picture.src=thumbnail;
        try { await picture.decode(); } catch { picture=null; }
      }
      const itemLines=wrap(ctx,name,tileWidth-20);
      return {picture,lines:itemLines};
    }));
    const gridRows=[];
    for (let i=0;i<items.length;i+=columns) {
      const tiles=items.slice(i,i+columns);
      const height=pictureSize+28+Math.max(...tiles.map(item => item.lines.length))*32;
      gridRows.push({tiles,height});
    }
    ctx.font=detailFont;
    const emptyLines=items.length ? [] : wrap(ctx,lines[0],width-inset*2);
    canvas.width=width;
    canvas.height=inset*2+title.length*50+stats.length*38+16+
      (gridRows.length
        ? gridRows.reduce((sum,row) => sum+row.height+gap,0)-gap
        : emptyLines.length*38);
    ctx.fillStyle='#f5f8f3';
    ctx.fillRect(0,0,width,canvas.height);
    ctx.fillStyle='#243a30';
    ctx.textBaseline='top';
    ctx.font=titleFont;
    let y=inset;
    for (const line of title) {
      ctx.fillText(line,inset,y);
      y+=50;
    }
    ctx.font=detailFont;
    for (const line of stats) {
      ctx.fillText(line,inset,y);
      y+=38;
    }
    y+=16;
    for (const line of emptyLines) {
      ctx.fillText(line,inset,y);
      y+=38;
    }
    ctx.font=nameFont;
    ctx.textAlign='center';
    for (const {tiles,height} of gridRows) {
      tiles.forEach((item,column) => {
        const x=inset+column*(tileWidth+gap);
        const center=x+tileWidth/2;
        if (item.picture) ctx.drawImage(item.picture,center-pictureSize/2,y+10,pictureSize,pictureSize);
        item.lines.forEach((line,index) => ctx.fillText(line,center,y+pictureSize+18+index*32));
      });
      y+=height+gap;
    }
    return canvas;
  }

  function renderPendingRows(pending, selected, pendingOpen=true) {
    if (!pending.length) return;
    const withSuggestions=pending.filter(row => flowers.has(canonical(row.dataset.provisional || ''))).length;
    const review=make('details');
    review.id='stock-pending';
    review.open=pendingOpen;
    const pendingList=make('ul',undefined,'stock-matches stock-inline-review');
    const list=make('datalist');
    list.id='stock-review-names-'+ ++rowId;
    const candidates=new Set();
    for (const row of pending) {
      for (const option of row.querySelectorAll('option')) candidates.add(option.value);
      if (row.dataset.provisional) candidates.add(row.dataset.provisional);
    }
    for (const name of flowers.keys()) candidates.add(name);
    list.append(...[...candidates].map(name=>new Option(name)));
    for (const [index,row] of pending.entries()) {
      const nameInput=row.querySelector('input');
      const item=make('li');
      const thumbnail=row.querySelector('img')?.src;
      if (thumbnail) {
        const image=make('img');
        image.src=thumbnail;
        image.alt='待確認的花朵';
        item.append(image);
      } else {
        const blank=make('span','', 'stock-review-placeholder');
        blank.setAttribute('aria-hidden','true');
        item.append(blank);
      }
      const guess=canonical(row.dataset.provisional || '');
      const guessedFlower=flowers.get(guess);
      const field=make('div',undefined,'stock-review-field');
      const label=make('label',guessedFlower ? '暫判花名' : '花名未辨識');
      const input=make('input');
      input.setAttribute('list',list.id);
      input.setAttribute('aria-label','第 '+(index+1)+' 格花名');
      input.placeholder='輸入花名';
      input.value=pendingDrafts.has(row) ? pendingDrafts.get(row) : (nameInput.value || (guessedFlower ? guess : ''));
      label.append(input);
      field.append(label);
      if (guessedFlower && selected && guessedFlower.owners.has(selected)) {
        field.append(make('small','好友花冊有這朵','stock-match-detail'));
      }
      pendingInputs.set(row,input);
      input.addEventListener('input',()=>{pendingDrafts.set(row,input.value);input.setCustomValidity('');});
      const actions=make('div',undefined,'stock-review-actions');
      const save=make('button','儲存','stock-review-save');
      const remove=make('button','刪除','stock-review-remove');
      save.type=remove.type='button';
      const saveName=()=>{
        const name=canonical(input.value);
        if (!flowers.has(name)) {
          input.setCustomValidity('找不到這個花名，請輸入圖鑑中的名稱。');
          input.reportValidity();
          return;
        }
        nameInput.value=name;
        pendingDrafts.delete(row);
        const sample=rowSamples.get(row);
        if (sample) rememberCorrection(name,sample);
        const included=!selected || flowers.get(name).owners.has(selected);
        input.blur();
        showMatches('已儲存「'+name+'」。'+(sample ? ' 已加入待上傳修正。' : '')+
          (!included ? ' 這位好友的花冊沒有這朵花。' : ''));
      };
      save.onclick=saveName;
      input.addEventListener('keydown',event=>{
        if (event.key==='Enter') {event.preventDefault();saveName();}
      });
      remove.onclick=()=>{
        row.remove();
        showMatches('已從本次比對刪除。');
      };
      actions.append(save,remove);
      item.append(field,actions);
      pendingList.append(item);
    }
    const note=pending.length+' 格待確認'+(withSuggestions?'（'+withSuggestions+' 格有暫判花名）':'');
    review.append(make('summary',note),list,pendingList);
    results.append(review);
  }

  function renderOtherMatches(entries,selected,open=false) {
    if (!entries.length) return;
    const detail=make('details');
    detail.id='stock-other-confirmed';
    detail.open=open;
    const list=make('ul',undefined,'stock-matches stock-confirmed');
    for (const [name,{thumbnail,sourceRows}] of entries) {
      const item=make('li');
      if (thumbnail) {
        const image=make('img');
        image.src=thumbnail;
        image.alt='';
        item.append(image);
      }
      const edit=make('button','編輯','stock-match-edit');
      edit.type='button';
      edit.setAttribute('aria-label','編輯 '+name);
      edit.onclick=()=>editMatch(name,thumbnail,sourceRows);
      item.append(make('span',name,'stock-match-label'),edit);
      list.append(item);
    }
    detail.append(make('summary',(selected?'其他已辨識花名':'已辨識花名')+'（'+entries.length+' 種）'),list);
    results.append(detail);
  }
  function showMatches(message='') {
    const selected=compareFriend.value;
    compareFriend.disabled=files.disabled || !rows.children.length;
    const pendingOpen=results.querySelector('#stock-pending')?.open ?? true;
    const otherOpen=results.querySelector('#stock-other-confirmed')?.open ?? !selected;
    const byName=new Map();
    const otherByName=new Map();
    const pending=[];
    for (const row of rows.children) {
      const name=canonical(row.querySelector('input').value);
      if (!flowers.has(name)) {pending.push(row);continue;}
      const group=selected && flowers.get(name).owners.has(selected) ? byName : otherByName;
      if (!group.has(name)) group.set(name,{thumbnail:'',sourceRows:[]});
      const match=group.get(name);
      match.sourceRows.push(row);
      match.thumbnail ||= row.querySelector('img')?.src || '';
    }
    const feedback=make('div',message,'stock-export-status');
    feedback.setAttribute('role','status');
    if (!selected) {
      const prompt=rows.children.length ? '選擇一位好友查看比對結果。' : '';
      results.replaceChildren(...(prompt ? [make('p',prompt)] : []), ...(message?[feedback]:[]));
      renderPendingRows(pending,selected,pendingOpen);
      renderOtherMatches([...otherByName],selected,otherOpen);
      return;
    }
    if (!rows.children.length && !message) {
      results.replaceChildren(make('p','目前沒有可比對的格子。請重新上傳截圖或手動補一筆。'));
      return;
    }
    const matches=[...byName];
    const list=make('ul',undefined,'stock-matches stock-confirmed');
    const lines=[];
    for (const [name,{thumbnail,sourceRows}] of matches) {
      const item=make('li');
      if (thumbnail) {
        const picture=make('img');
        picture.src=thumbnail;
        picture.alt='';
        item.append(picture);
      }
      lines.push(name);
      const edit=make('button','編輯','stock-match-edit');
      edit.type='button';
      edit.setAttribute('aria-label','編輯 '+name);
      edit.onclick=() => editMatch(name,thumbnail,sourceRows);
      item.append(make('span',name,'stock-match-label'),edit);
      list.append(item);
    }
    const title='截圖中「'+selected+'」有的花（'+matches.length+' 種）';
    const withSuggestions=pending.filter(row => flowers.has(canonical(row.dataset.provisional || ''))).length;
    const note=pending.length ? pending.length+' 格待確認，其中 '+withSuggestions+' 格有暫判花名。' : '';
    const summary=note ? [title,note] : [title];
    if (!matches.length) lines.push(pending.length ? '目前還沒有已確認的符合結果。' : '沒有符合的花。');
    const actions=make('div',undefined,'actions');
    const capture=make('button','截圖結果');
    const copy=make('button','拷貝清單');
    capture.type=copy.type='button';
    capture.onclick=() => document.dispatchEvent(new CustomEvent('flower-stock-capture',{detail:{
      filename:selected+'-倉庫截圖比對',
      render:wrap => renderResults(summary,lines,matches,wrap),
    }}));
    copy.onclick=() => copyResults(copy,summary,lines);
    actions.append(capture,copy);
    results.replaceChildren(make('h3',title),actions,feedback,list);
    if (!matches.length) results.append(make('p',lines[0]));
    renderPendingRows(pending,selected,pendingOpen);
    renderOtherMatches([...otherByName],selected,otherOpen);
  }
})();
