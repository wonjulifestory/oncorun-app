"use strict";
// Local-only event certificate. No uploads, gallery access, persistent photo storage or face recognition.
(() => {
  const $ = id => document.getElementById(id);
  let record = null, stream = null, requestId = 0, photo = null, photoAt = null, busy = false, dayTimer = null;
  const day = value => { const d = new Date(value); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const dateLabel = value => new Date(value).toLocaleDateString("ko-KR", {year:"numeric",month:"long",day:"numeric"});
  const clock = seconds => { const s=Math.max(0,Math.round(seconds)), h=Math.floor(s/3600), m=Math.floor(s%3600/60); return `${h?`${h}:`:""}${String(m).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`; };
  const participant = () => $("certificateName").value.trim().slice(0,30) || "참가자";
  const notice = "이벤트용 기념 이미지이며, 공신력 있는 공식 증명서가 아닙니다.";
  const participation = () => record?.kind === "participation";
  const title = () => participation() ? "참가 기념 이미지" : "완주 기념 증명서";
  const certYear = () => {
    if (Number.isFinite(record?.editionYear)) return record.editionYear;
    const d = record?.date ? new Date(record.date) : new Date();
    return Number.isFinite(d.getTime()) ? d.getFullYear() : 2026;
  };
  const certEditionLabel = () => {
    if (participation() && record?.label && /온코런/.test(record.label)) return record.label;
    const y = certYear(), n = y - 2024;
    return n >= 1 ? `제${n}회 온코런` : `${y} 온코런`;
  };
  const organizers = window.ONCORUN_CONFIG.organizers;
  const organizerLabels = organizers.map(name => name.split(" "));
  const organizerImages = window.ONCORUN_CONFIG.organizerLogos.map((src, i) => {
    const item=document.createElement("div"), img=new Image(), label=document.createElement("span");
    img.src=src; img.alt=`${organizers[i]} 심벌`; img.decoding="async";
    label.textContent=organizers[i]; item.append(img,label); $("certificateOrganizerLogos").append(item);
    return img;
  });
  const status = text => { $("certificateStatus").textContent = text; };
  function syncExportButtons() {
    $("certificateDownload").disabled=$("certificateShare").disabled=busy || !record || !!record.preview;
  }
  function portraitLayout() {
    const hasPortrait = !!(stream || photo);
    $("certificatePortrait").hidden = !hasPortrait;
    $("certificatePanel").classList.toggle("hasPortrait", hasPortrait);
    $("certificateRemovePhoto").setAttribute("aria-pressed", String(!hasPortrait));
  }
  function stopCamera() {
    requestId++; clearInterval(dayTimer); dayTimer = null;
    for (const track of stream?.getTracks() || []) track.stop();
    stream = null; $("certificateVideo").srcObject = null; $("certificateVideo").hidden = true;
    $("certificateCamera").disabled = false; $("certificateStopCamera").hidden = true;
    $("certificateCamera").textContent = photo ? "실시간 셀카 교체" : "실시간 셀카 켜기";
    $("certificatePhoto").hidden = !photo; $("certificatePlaceholder").hidden = !!photo;
    portraitLayout();
  }
  function clearPhoto() {
    stopCamera(); photo = null; photoAt = null; $("certificatePhoto").removeAttribute("src");
    $("certificatePhoto").hidden = true; $("certificatePlaceholder").hidden = false;
    $("certificatePhotoTime").textContent = ""; $("certificateRemovePhoto").hidden = false;
    $("certificateCamera").textContent = "실시간 셀카 켜기";
    portraitLayout();
  }
  async function startCamera() {
    if (!record || busy) return;
    if (day(Date.now()) !== day(record.date)) { status("셀카는 표시된 날짜 당일에만 넣을 수 있어요. 참가 기념용은 다시 선택하면 오늘 날짜로 만들 수 있어요."); return; }
    if (!navigator.mediaDevices?.getUserMedia) { status("이 브라우저에서는 실시간 카메라를 사용할 수 없어요. Safari 또는 Chrome에서 열어 주세요."); return; }
    stopCamera(); const id = requestId;
    $("certificateCamera").disabled = true; status("카메라 허용을 요청하고 있어요. 마이크는 사용하지 않아요.");
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:720},height:{ideal:720}},audio:false});
      if (id !== requestId || $("certificatePanel").hidden || document.visibilityState !== "visible") { acquired.getTracks().forEach(t=>t.stop()); return; }
      stream = acquired; const video=$("certificateVideo"); video.srcObject=stream; video.hidden=false;
      portraitLayout();
      $("certificatePhoto").hidden=true; $("certificatePlaceholder").hidden=true;
      $("certificateStopCamera").hidden=false; await video.play();
      if (id !== requestId) return;
      $("certificateCamera").disabled=false;
      status("증명서 안의 실시간 모습을 확인하세요. 다운로드·공유를 누르는 순간의 모습이 들어가요.");
      dayTimer=setInterval(()=>{ if(record && day(Date.now())!==day(record.date)) { stopCamera(); status("날짜가 바뀌어 카메라를 종료했어요. 당일 촬영만 가능해요."); } },1000);
    } catch (error) {
      if (id !== requestId) return;
      stopCamera(); status(error.name === "NotAllowedError" ? "카메라가 허용되지 않았어요. 사진 없이도 증명서를 다운로드할 수 있어요." : "카메라를 열 수 없어요. 다른 앱의 카메라 사용을 종료한 뒤 다시 눌러 주세요.");
    }
  }
  function captureCurrentFrame() {
    if (!stream) return;
    const video=$("certificateVideo");
    if (day(Date.now())!==day(record.date)) { stopCamera(); throw Error("표시된 날짜 당일에만 셀카를 넣을 수 있어요."); }
    if (video.readyState<2 || !video.videoWidth || !stream.getVideoTracks().some(t=>t.readyState==="live")) throw Error("카메라 화면이 준비된 뒤 다시 눌러 주세요.");
    const canvas=document.createElement("canvas"); canvas.width=canvas.height=600;
    const ctx=canvas.getContext("2d"), side=Math.min(video.videoWidth,video.videoHeight);
    ctx.translate(600,0); ctx.scale(-1,1);
    ctx.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,600,600);
    photo=canvas; photoAt=Date.now(); $("certificatePhoto").src=canvas.toDataURL("image/jpeg",0.9);
    $("certificatePhotoTime").textContent=`실시간 셀카 · ${new Date(photoAt).toLocaleString("ko-KR")} (기기 시간)`;
    $("certificateRemovePhoto").hidden=false; stopCamera();
  }
  function drawCertificate() {
    const c=document.createElement("canvas"); c.width=1080;c.height=1600;
    const x=c.getContext("2d"), font='"Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    const txt=(s,y,size=28,color="#183b65",weight=500)=>{x.fillStyle=color;x.font=`${weight} ${size}px ${font}`;x.textAlign="center";x.fillText(s,540,y,930);};
    x.fillStyle="#fffdf7";x.fillRect(0,0,1080,1600);
    x.strokeStyle="#bd9b51";x.lineWidth=3;x.strokeRect(35,35,1010,1530);x.lineWidth=1;x.strokeRect(48,48,984,1504);
    x.fillStyle="#00215d";x.fillRect(49,49,982,88);
    txt(`O N C O R U N   ${String(certYear()).split("").join(" ")}`,105,28,"#e8c775",700);
    txt(title(),231,60,"#00215d",800);txt(`${participation()?"TOGETHER":"FINISHER"} · ${certEditionLabel()}`,282,24,"#856000",600);
    const rule=(y,left=128,right=952)=>{x.strokeStyle="#d9c89e";x.lineWidth=1;x.beginPath();x.moveTo(left,y);x.lineTo(right,y);x.stroke();};
    rule(320);
    if(photo) {
      x.save();x.beginPath();x.arc(540,470,112,0,Math.PI*2);x.clip();x.drawImage(photo,428,358,224,224);x.restore();
      x.strokeStyle="#bd9b51";x.lineWidth=3;x.beginPath();x.arc(540,470,120,0,Math.PI*2);x.stroke();
      txt(participant(),658,54,"#00215d",800);
    } else {
      txt("다시 뛰는 삶, 함께 걷는 희망",442,26,"#856000",500);
      txt(participant(),585,96,"#00215d",800);
      rule(633,400,680);
    }
    txt(`${record.bib ? `배번 ${record.bib} · ` : ""}${record.label}`,704,32,"#475569");
    txt(participation()?"함께한 오늘, 소중한 순간을 기억합니다.":"함께 달린 오늘, 당신의 완주를 축하합니다.",762,26,"#475569");
    const z=window.Intensity.ZONES[record.zone], stat=(label,value,cx,cy)=>{
      x.fillStyle="#f0f2f3";x.fillRect(cx-212,cy-55,424,135);
      x.fillStyle="#bd9b51";x.fillRect(cx-212,cy-55,424,3);
      x.textAlign="center";x.font=`500 24px ${font}`;x.fillStyle="#64748b";x.fillText(label,cx,cy-12);
      x.font=`800 42px ${font}`;x.fillStyle="#00215d";x.fillText(value,cx,cy+46,400);
    };
    if (participation()) {
      txt("함께 걷고, 함께 달리고",901,38,"#00215d",700);
      txt("오늘의 나를 응원합니다",970,34,"#856000",600);
      rule(1030);
    } else {
      stat("완주 시간",clock(record.seconds),310,859);stat("완주 거리",`${record.km} km`,770,859);
      stat("평균 페이스",`${window.Intensity.paceStr(record.kmh)} /km`,310,1019);stat("운동 강도 (추정)",z?.label||"–",770,1019);
    }
    txt(dateLabel(record.date),1138,28,"#00215d",700);
    rule(1170); txt("주최",1205,22,"#856000",700);
    organizerImages.forEach((img,i)=>{
      const cx=240+i*300, scale=Math.min(250/img.naturalWidth,78/img.naturalHeight), w=img.naturalWidth*scale,h=img.naturalHeight*scale;
      x.drawImage(img,cx-w/2,1228+(78-h)/2,w,h);
      x.fillStyle="#183b65";x.font=`700 23px ${font}`;x.textAlign="center";
      organizerLabels[i].forEach((line,j)=>x.fillText(line,cx,1340+j*32,280));
    });
    txt(participation()?`${certEditionLabel()} · 참가 기념`:"완주 확인: 참가자 직접 확인 · 온코런 앱 기록",1418,21,"#64748b");
    if(photoAt) txt(`셀카 ${new Date(photoAt).toLocaleString("ko-KR")} · 기기 시간 기준`,1450,19,"#64748b");
    txt("이벤트용 기념 이미지",1500,24,"#856000",700);
    txt("공신력 있는 공식 증명서가 아닙니다.",1537,22,"#64748b");
    return c;
  }
  async function exportCertificate(share) {
    if (!record || record.preview || record.completed===false || busy) return;
    busy=true; $("certificateDownload").disabled=$("certificateShare").disabled=true;
    try {
      captureCurrentFrame();
      const exportingRecord=record;
      try { await Promise.all(organizerImages.map(img=>img.decode())); }
      catch { throw Error("주최 심벌을 불러오지 못했어요. 연결을 확인하고 다시 다운로드해 주세요."); }
      if(record!==exportingRecord) return;
      if(photoAt && day(photoAt)!==day(record.date)) throw Error("사진 날짜가 표시된 날짜와 일치하지 않아요. 사진을 지우고 다시 시도해 주세요.");
      const name=`온코런_${participation()?"참가기념":"완주기념"}_${day(record.date)}.png`, shareTitle=`온코런 ${title()}`;
      const canvas=drawCertificate(), blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!blob) throw Error("이미지를 만들지 못했어요. 다시 시도해 주세요.");
      const file=new File([blob],name,{type:"image/png"});
      if(share && navigator.canShare?.({files:[file]}) && navigator.share) {
        await navigator.share({files:[file],title:shareTitle});status("공유 메뉴에서 이미지 저장 또는 공유를 선택할 수 있어요.");
      } else {
        const url=URL.createObjectURL(blob), a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
        status("PNG 다운로드를 요청했어요. 휴대폰에서는 다운로드한 이미지를 열어 사진으로 저장할 수 있어요.");
      }
    } catch(error) {status(error.name==="AbortError"?"공유를 취소했어요.":error.message||"저장하지 못했어요. 다시 시도해 주세요.");}
    finally {busy=false;syncExportButtons();}
  }
  function show(rec) {
    clearPhoto(); record=rec; $("certificatePanel").hidden=rec.completed===false;
    if(rec.completed===false)return;
    $("certificateName").value="";$("certificatePerson").textContent="참가자";
    const isParticipant=participation(), y=certYear(), ed=certEditionLabel();
    if($("certificateYearBanner")) $("certificateYearBanner").textContent=`ONCORUN ${y}`;
    $("certificatePanel").setAttribute("aria-label",title());$("certificateTitle").textContent=title();
    $("certificateSubtitle").textContent=`${isParticipant?"TOGETHER":"FINISHER"} · ${ed}`;
    $("certificatePlaceholder").textContent=isParticipant?"📸":"🏅";
    $("certificateWish").textContent=isParticipant?"함께한 오늘, 소중한 순간을 기억합니다.":"함께 달린 오늘, 당신의 완주를 축하합니다.";
    $("certificateConfirmation").textContent=isParticipant?`${ed} · 참가 기념`:"완주 확인: 참가자 직접 확인 · 온코런 앱 기록";
    $("certificateStats").hidden=isParticipant;
    $("certificateCourse").textContent=rec.label;$("certificateTime").textContent=isParticipant?"":clock(rec.seconds);$("certificateKm").textContent=isParticipant?"":`${rec.km} km`;
    $("certificatePace").textContent=isParticipant?"":`${window.Intensity.paceStr(rec.kmh)} /km`;$("certificateDate").textContent=dateLabel(rec.date);
    $("certificateBib").textContent=rec.bib?`배번 ${rec.bib}`:isParticipant?"PARTICIPANT":"FINISHER";$("certificateNotice").textContent=notice;
    $("certificateDownload").textContent=isParticipant?"기념 이미지 다운로드":"증명서 다운로드";
    $("certificateCameraHelp").textContent=`셀카는 선택이에요. 사진칸에 전면 카메라가 켜지고, 다운로드·공유 순간의 모습을 넣어요. ${isParticipant?"표시된 날짜":"완주 날짜"} 당일만 가능하며 기기 시간을 기준으로 확인해요.`;
    $("certificatePreview").hidden=!rec.preview;
    if(rec.preview) {
      $("certificateTime").textContent="--:--";$("certificateKm").textContent="– km";$("certificatePace").textContent="– /km";
      $("certificateDate").textContent="완주 날짜가 표시돼요";
      $("certificateWish").textContent="완주 후 나의 기록으로 채워질 기념장이에요.";
      $("certificateConfirmation").textContent="디자인 미리보기 · 완주 기록 없음";
      $("certificateCameraHelp").textContent="이름과 실시간 셀카로 미리 꾸며 볼 수 있어요. 사진 없이 이름만 크게 표시할 수도 있어요.";
      $("certificateDownload").textContent="완주 후 다운로드";
    }
    syncExportButtons();
    status(rec.preview?"완주 기록을 저장하면 다운로드·공유할 수 있어요.":"");
  }
  $("certificateCamera").addEventListener("click",startCamera);
  $("certificateStopCamera").addEventListener("click",()=>{stopCamera();status("카메라를 종료했어요.");});
  $("certificateRemovePhoto").addEventListener("click",()=>{clearPhoto();status("사진 없이 이름을 크게 넣어요. 입력한 이름은 그대로 유지돼요.");});
  $("certificateName").addEventListener("input",()=>{$("certificatePerson").textContent=participant();});
  $("certificateDownload").addEventListener("click",()=>exportCertificate(false));
  $("certificateShare").addEventListener("click",()=>exportCertificate(true));
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")stopCamera();});
  window.addEventListener("pagehide",stopCamera);
  window.OncoCertificate={show,hide:()=>{clearPhoto();record=null;$("certificateName").value="";$("certificatePanel").hidden=true;}};
})();
