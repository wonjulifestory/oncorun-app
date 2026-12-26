"use strict";
// Local-only event certificate. No uploads, gallery access, persistent photo storage or face recognition.
(() => {
  const $ = id => document.getElementById(id);
  const L = () => window.OncoI18n;
  const T = (k, v) => L().t(k, v);
  const loc = () => (L().isKo() ? "ko-KR" : "en-US");
  let record = null, stream = null, requestId = 0, photo = null, photoAt = null, busy = false, dayTimer = null;
  const day = value => { const d = new Date(value); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
  const dateLabel = value => new Date(value).toLocaleDateString(loc(), {year:"numeric",month:"long",day:"numeric"});
  const clock = seconds => { const s=Math.max(0,Math.round(seconds)), h=Math.floor(s/3600), m=Math.floor(s%3600/60); return `${h?`${h}:`:""}${String(m).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`; };
  const participant = () => $("certificateName").value.trim().slice(0,30) || T("certParticipantDefault");
  const participation = () => record?.kind === "participation";
  const title = () => participation() ? T("certTitlePart") : T("certTitleFin");
  const certYear = () => {
    if (Number.isFinite(record?.editionYear)) return record.editionYear;
    const d = record?.date ? new Date(record.date) : new Date();
    return Number.isFinite(d.getTime()) ? d.getFullYear() : 2026;
  };
  const certEditionLabel = () => L().editionLabel(certYear());
  const recCourseLabel = () => {
    if (!record) return "";
    if (record.preview) return T("photoPreviewCourse");
    if (participation()) return certEditionLabel();
    if (record.act) return T(record.act === "run" ? "runLabel" : "walkLabel");
    return String(record.label || "");
  };
  const currentOrganizers = () => (L().isKo() ? window.ONCORUN_CONFIG.organizers : (window.ONCORUN_CONFIG.organizersEn || window.ONCORUN_CONFIG.organizers));
  const organizerDom = [];
  const organizerImages = window.ONCORUN_CONFIG.organizerLogos.map((src, i) => {
    const item=document.createElement("div"), img=new Image(), label=document.createElement("span");
    const orgName = currentOrganizers()[i] || "";
    img.src=src; img.alt=`${orgName} logo`; img.decoding="async";
    label.textContent=orgName; item.append(img,label); $("certificateOrganizerLogos").append(item);
    organizerDom.push({ img, label });
    return img;
  });
  function syncOrganizerLabels() {
    const orgs = currentOrganizers();
    organizerDom.forEach((d, i) => {
      d.label.textContent = orgs[i] || "";
      d.img.alt = `${orgs[i] || ""} logo`;
    });
  }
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
    $("certificateCamera").textContent = photo ? T("certCamSwap") : T("certCamOn");
    $("certificatePhoto").hidden = !photo; $("certificatePlaceholder").hidden = !!photo;
    portraitLayout();
  }
  function clearPhoto() {
    stopCamera(); photo = null; photoAt = null; $("certificatePhoto").removeAttribute("src");
    $("certificatePhoto").hidden = true; $("certificatePlaceholder").hidden = false;
    $("certificatePhotoTime").textContent = ""; $("certificateRemovePhoto").hidden = false;
    $("certificateCamera").textContent = T("certCamOn");
    portraitLayout();
  }
  async function startCamera() {
    if (!record || busy) return;
    if (day(Date.now()) !== day(record.date)) { status(T("certErrSameDay")); return; }
    if (!navigator.mediaDevices?.getUserMedia) { status(T("certErrNoCam")); return; }
    stopCamera(); const id = requestId;
    $("certificateCamera").disabled = true; status(T("certStatusCamReq"));
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:720},height:{ideal:720}},audio:false});
      if (id !== requestId || $("certificatePanel").hidden || document.visibilityState !== "visible") { acquired.getTracks().forEach(t=>t.stop()); return; }
      stream = acquired; const video=$("certificateVideo"); video.srcObject=stream; video.hidden=false;
      portraitLayout();
      $("certificatePhoto").hidden=true; $("certificatePlaceholder").hidden=true;
      $("certificateStopCamera").hidden=false; await video.play();
      if (id !== requestId) return;
      $("certificateCamera").disabled=false;
      status(T("certStatusCamReady"));
      dayTimer=setInterval(()=>{ if(record && day(Date.now())!==day(record.date)) { stopCamera(); status(T("certStatusDayChanged")); } },1000);
    } catch (error) {
      if (id !== requestId) return;
      stopCamera(); status(error.name === "NotAllowedError" ? T("certErrCamDenied") : T("certErrCamOpen"));
    }
  }
  function captureCurrentFrame() {
    if (!stream) return;
    const video=$("certificateVideo");
    if (day(Date.now())!==day(record.date)) { stopCamera(); throw Error(T("certErrCapDay")); }
    if (video.readyState<2 || !video.videoWidth || !stream.getVideoTracks().some(t=>t.readyState==="live")) throw Error(T("certErrCapWait"));
    const canvas=document.createElement("canvas"); canvas.width=canvas.height=600;
    const ctx=canvas.getContext("2d"), side=Math.min(video.videoWidth,video.videoHeight);
    ctx.translate(600,0); ctx.scale(-1,1);
    ctx.drawImage(video,(video.videoWidth-side)/2,(video.videoHeight-side)/2,side,side,0,0,600,600);
    photo=canvas; photoAt=Date.now(); $("certificatePhoto").src=canvas.toDataURL("image/jpeg",0.9);
    $("certificatePhotoTime").textContent=T("certLiveSelfieTime", { time: new Date(photoAt).toLocaleString(loc()) });
    $("certificateRemovePhoto").hidden=false; stopCamera();
  }
  function drawCertificate() {
    const c=document.createElement("canvas"); c.width=1080;c.height=1600;
    const x=c.getContext("2d"), font='"Malgun Gothic", "Apple SD Gothic Neo", -apple-system, BlinkMacSystemFont, sans-serif';
    const txt=(s,y,size=28,color="#183b65",weight=500)=>{x.fillStyle=color;x.font=`${weight} ${size}px ${font}`;x.textAlign="center";x.fillText(s,540,y,930);};
    x.fillStyle="#fffdf7";x.fillRect(0,0,1080,1600);
    x.strokeStyle="#bd9b51";x.lineWidth=3;x.strokeRect(35,35,1010,1530);x.lineWidth=1;x.strokeRect(48,48,984,1504);
    x.fillStyle="#00215d";x.fillRect(49,49,982,88);
    txt(`O N C O R U N   ${String(certYear()).split("").join(" ")}`,105,28,"#e8c775",700);
    txt(title(),231,56,"#00215d",800);txt(`${participation()?"TOGETHER":"FINISHER"} · ${certEditionLabel()}`,282,24,"#856000",600);
    const rule=(y,left=128,right=952)=>{x.strokeStyle="#d9c89e";x.lineWidth=1;x.beginPath();x.moveTo(left,y);x.lineTo(right,y);x.stroke();};
    rule(320);
    if(photo) {
      x.save();x.beginPath();x.arc(540,470,112,0,Math.PI*2);x.clip();x.drawImage(photo,428,358,224,224);x.restore();
      x.strokeStyle="#bd9b51";x.lineWidth=3;x.beginPath();x.arc(540,470,120,0,Math.PI*2);x.stroke();
      txt(participant(),658,54,"#00215d",800);
    } else {
      txt(T("certMotto"),442,26,"#856000",500);
      txt(participant(),585,96,"#00215d",800);
      rule(633,400,680);
    }
    txt(`${record.bib ? `${T("bibPrefix", { bib: record.bib })} · ` : ""}${recCourseLabel()}`,704,32,"#475569");
    txt(participation()?T("certWishPart"):T("certWishFin"),762,26,"#475569");
    const z=window.Intensity.ZONES[record.zone], stat=(label,value,cx,cy)=>{
      x.fillStyle="#f0f2f3";x.fillRect(cx-212,cy-55,424,135);
      x.fillStyle="#bd9b51";x.fillRect(cx-212,cy-55,424,3);
      x.textAlign="center";x.font=`500 24px ${font}`;x.fillStyle="#64748b";x.fillText(label,cx,cy-12);
      x.font=`800 42px ${font}`;x.fillStyle="#00215d";x.fillText(value,cx,cy+46,400);
    };
    if (participation()) {
      txt(T("certCanvasPartLine1"),901,38,"#00215d",700);
      txt(T("certCanvasPartLine2"),970,34,"#856000",600);
      rule(1030);
    } else {
      stat(T("certStatTime"),clock(record.seconds),310,859);stat(T("certStatKm"),`${record.km} km`,770,859);
      stat(T("certStatPace"),`${window.Intensity.paceStr(record.kmh)} /km`,310,1019);stat(T("certStatInt"),z?.label||"–",770,1019);
    }
    txt(dateLabel(record.date),1138,28,"#00215d",700);
    rule(1170); txt(T("certOrganizerLbl"),1205,22,"#856000",700);
    const orgLines = currentOrganizers().map(name => L().isKo() ? name.split(" ") : [name]);
    organizerImages.forEach((img,i)=>{
      const cx=240+i*300, scale=Math.min(250/img.naturalWidth,78/img.naturalHeight), w=img.naturalWidth*scale,h=img.naturalHeight*scale;
      x.drawImage(img,cx-w/2,1228+(78-h)/2,w,h);
      x.fillStyle="#183b65";x.font=`700 ${L().isKo()?23:18}px ${font}`;x.textAlign="center";
      orgLines[i].forEach((line,j)=>x.fillText(line,cx,1340+j*32,280));
    });
    txt(participation()?T("certConfPart", { ed: certEditionLabel() }):T("certConfFin"),1418,21,"#64748b");
    if(photoAt) txt(T("certCanvasSelfieTime", { time: new Date(photoAt).toLocaleString(loc()) }),1450,19,"#64748b");
    txt(T("certNoticeLine1"),1500,24,"#856000",700);
    txt(T("certNoticeLine2"),1537,22,"#64748b");
    return c;
  }
  async function exportCertificate(share) {
    if (!record || record.preview || record.completed===false || busy) return;
    busy=true; $("certificateDownload").disabled=$("certificateShare").disabled=true;
    try {
      captureCurrentFrame();
      const exportingRecord=record;
      try { await Promise.all(organizerImages.map(img=>img.decode())); }
      catch { throw Error(T("certErrOrgImg")); }
      if(record!==exportingRecord) return;
      if(photoAt && day(photoAt)!==day(record.date)) throw Error(T("certErrPhotoDay"));
      const name=`${T("certFilePrefix")}_${participation()?T("certFilePart"):T("certFileFin")}_${day(record.date)}.png`, shareTitle=`${T("brandTitle")} ${title()}`;
      const canvas=drawCertificate(), blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!blob) throw Error(T("certErrBlob"));
      const file=new File([blob],name,{type:"image/png"});
      if(share && navigator.canShare?.({files:[file]}) && navigator.share) {
        await navigator.share({files:[file],title:shareTitle});status(T("certStatusShared"));
      } else {
        const url=URL.createObjectURL(blob), a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
        status(T("certStatusDownloaded"));
      }
    } catch(error) {status(error.name==="AbortError"?T("certStatusShareCancel"):error.message||T("certStatusSaveFail"));}
    finally {busy=false;syncExportButtons();}
  }
  function paintRecord() {
    if (!record || record.completed === false) return;
    syncOrganizerLabels();
    $("certificatePerson").textContent = participant();
    const isParticipant=participation(), y=certYear(), ed=certEditionLabel();
    if($("certificateYearBanner")) $("certificateYearBanner").textContent=`ONCORUN ${y}`;
    $("certificatePanel").setAttribute("aria-label",title());$("certificateTitle").textContent=title();
    $("certificateSubtitle").textContent=`${isParticipant?"TOGETHER":"FINISHER"} · ${ed}`;
    $("certificatePlaceholder").textContent=isParticipant?"📸":"🏅";
    $("certificateWish").textContent=isParticipant?T("certWishPart"):T("certWishFin");
    $("certificateConfirmation").textContent=isParticipant?T("certConfPart", { ed }):T("certConfFin");
    $("certificateStats").hidden=isParticipant;
    $("certificateCourse").textContent=recCourseLabel();
    $("certificateTime").textContent=isParticipant?"":clock(record.seconds);
    $("certificateKm").textContent=isParticipant?"":`${record.km} km`;
    $("certificatePace").textContent=isParticipant?"":`${window.Intensity.paceStr(record.kmh)} /km`;
    $("certificateDate").textContent=dateLabel(record.date);
    $("certificateBib").textContent=record.bib?T("bibPrefix", { bib: record.bib }):isParticipant?"PARTICIPANT":"FINISHER";
    $("certificateNotice").textContent=T("certNotice");
    $("certificateDownload").textContent=isParticipant?T("certDownloadPart"):T("certDownloadFin");
    $("certificateCamera").textContent = photo ? T("certCamSwap") : T("certCamOn");
    if (photoAt) $("certificatePhotoTime").textContent = T("certLiveSelfieTime", { time: new Date(photoAt).toLocaleString(loc()) });
    $("certificateCameraHelp").textContent=isParticipant?T("certCamHelpPart"):T("certCamHelpFin");
    $("certificatePreview").hidden=!record.preview;
    if(record.preview) {
      $("certificateTime").textContent="--:--";$("certificateKm").textContent="– km";$("certificatePace").textContent="– /km";
      $("certificateDate").textContent=T("certDatePreview");
      $("certificateWish").textContent=T("certWishPreview");
      $("certificateConfirmation").textContent=T("certConfPreview");
      $("certificateCameraHelp").textContent=T("certCamHelpPreview");
      $("certificateDownload").textContent=T("certDownloadPreview");
    }
    syncExportButtons();
  }
  function show(rec) {
    clearPhoto(); record=rec; $("certificatePanel").hidden=rec.completed===false;
    if(rec.completed===false)return;
    $("certificateName").value="";
    paintRecord();
    status(rec.preview?T("certPreviewStatus"):"");
  }
  function refresh() {
    syncOrganizerLabels();
    if (!record || $("certificatePanel").hidden) return;
    paintRecord();
    if (record.preview) status(T("certPreviewStatus"));
  }
  $("certificateCamera").addEventListener("click",startCamera);
  $("certificateStopCamera").addEventListener("click",()=>{stopCamera();status(T("certStatusCamOff"));});
  $("certificateRemovePhoto").addEventListener("click",()=>{clearPhoto();status(T("certStatusNoPhoto"));});
  $("certificateName").addEventListener("input",()=>{$("certificatePerson").textContent=participant();});
  $("certificateDownload").addEventListener("click",()=>exportCertificate(false));
  $("certificateShare").addEventListener("click",()=>exportCertificate(true));
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")stopCamera();});
  window.addEventListener("pagehide",stopCamera);
  window.OncoCertificate={show,refresh,hide:()=>{clearPhoto();record=null;$("certificateName").value="";$("certificatePanel").hidden=true;}};
})();
