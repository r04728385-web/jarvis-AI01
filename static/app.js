const $=id=>document.getElementById(id);
const sidKey="jarvis_session_id";
let sid=localStorage.getItem(sidKey);
if(!sid){sid=(crypto.randomUUID?crypto.randomUUID():("sid_"+Date.now()+"_"+Math.random().toString(36).slice(2)));localStorage.setItem(sidKey,sid)}
let stream=null, analyzing=false, busy=false, recognition=null;
function bubble(text,who){const d=document.createElement("div");d.className="bubble "+who;d.textContent=text;$("chatlog").appendChild(d);$("chatlog").scrollTop=$("chatlog").scrollHeight}
async function post(url,data){const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw new Error(j.error||"Ошибка сервера");return j}
async function send(){const input=$("message"),msg=input.value.trim();if(!msg)return;input.value="";bubble(msg,"user");$("send").disabled=true;try{const j=await post("/ask",{session_id:sid,message:msg});bubble(j.answer,"ai");speak(j.answer)}catch(e){bubble("Ошибка: "+e.message,"ai")}finally{$("send").disabled=false}}
$("send").onclick=send;$("message").addEventListener("keydown",e=>{if(e.key==="Enter")send()});
function speak(t){if(!("speechSynthesis"in window))return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang="ru-RU";speechSynthesis.speak(u)}
$("stopvoice").onclick=()=>speechSynthesis?.cancel();
$("mic").onclick=()=>{const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Rec){$("visionStatus").textContent="Голосовой ввод не поддерживается. Открой сайт в Chrome.";return}
if(recognition){try{recognition.stop()}catch{}}
recognition=new Rec();recognition.lang="ru-RU";recognition.interimResults=false;recognition.onstart=()=>$("mic").textContent="🎙 Слушаю…";recognition.onend=()=>$("mic").textContent="🎙 Говорить";recognition.onerror=e=>bubble("Ошибка микрофона: "+e.error,"ai");recognition.onresult=e=>{$("message").value=e.results[0][0].transcript;send()};try{recognition.start()}catch(e){bubble("Не удалось запустить микрофон: "+e.message,"ai")}};
$("clear").onclick=async()=>{if(!confirm("Удалить историю разговоров этой сессии?"))return;try{await post("/memory/clear",{session_id:sid});$("chatlog").innerHTML="";bubble("Память этой сессии очищена.","ai")}catch(e){bubble(e.message,"ai")}};
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{document.querySelectorAll(".tab,.pane").forEach(x=>x.classList.remove("active"));b.classList.add("active");$(b.dataset.tab).classList.add("active")});

let timer=null;

async function startCamera(){
  try{
    stream=await navigator.mediaDevices.getUserMedia({
      video:{
        facingMode:{ideal:"environment"},
        width:{ideal:640},
        height:{ideal:480}
      },
      audio:false
    });

    $("video").srcObject=stream;
    analyzing=true;
    $("realtime").textContent="Автосканирование включено";
    document.querySelector(".cameraBox").classList.add("scanning");
    $("visionStatus").textContent="Камера включена. Автоматический анализ...";

    await $("video").play();
    analyzeFrame();

  }catch(e){
    $("visionStatus").textContent="Ошибка камеры: "+e.message;
  }
}

function stopCamera(){
  analyzing=false;
  clearInterval(timer);
  timer=null;

  if(stream){
    stream.getTracks().forEach(t=>t.stop());
    stream=null;
  }

  $("video").srcObject=null;
  document.querySelector(".cameraBox").classList.remove("scanning");
  $("realtime").textContent="Автосканирование";
  $("visionStatus").textContent="Камера выключена.";
}

$("cameraStart").onclick=startCamera;
$("cameraStop").onclick=stopCamera;

async function analyzeFrame(){
  if(!stream||!analyzing||busy)return;

  const v=$("video"),c=$("canvas");
  if(v.readyState<2||!v.videoWidth)return;

  busy=true;

  try{
    c.width=480;
    c.height=Math.round(480*v.videoHeight/v.videoWidth);
    c.getContext("2d").drawImage(v,0,0,c.width,c.height);

    const image=c.toDataURL("image/jpeg",0.58);
    const j=await post("/vision",{image});

    $("visionResult").textContent=j.answer;
    $("visionStatus").textContent=
      "Автосканирование · "+new Date().toLocaleTimeString();

  }catch(e){
    $("visionStatus").textContent=e.message;
  } finally {
    busy = false;
    if (stream && analyzing) {
        timer = setTimeout(analyzeFrame, 1500);
    }
  }
}

let scene,camera,renderer,mesh,animId,drag=false,lastX=0,lastY=0,modelType="skeleton";
function makeModel(type){if(!window.THREE)return;modelType=type;if(mesh){scene.remove(mesh);mesh.traverse(o=>{o.geometry?.dispose();if(o.material?.dispose)o.material.dispose()})}mesh=new THREE.Group();const mat=new THREE.MeshStandardMaterial({color:0x55cfff,metalness:.25,roughness:.35,wireframe:type==="skeleton"});
function sphere(x,y,z,sx,sy,sz,color=0x55cfff){const m=new THREE.Mesh(new THREE.SphereGeometry(1,18,14),new THREE.MeshStandardMaterial({color,metalness:.2,roughness:.4,transparent:true,opacity:.88}));m.position.set(x,y,z);m.scale.set(sx,sy,sz);mesh.add(m)}
function bone(a,b,r=.045){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=new THREE.Vector3().subVectors(B,A);const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),8),mat);m.position.copy(A).add(B).multiplyScalar(.5);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());mesh.add(m)}
if(type==="skeleton"){sphere(0,1.65,0,.23,.27,.2);bone([0,1.38,0],[0,.45,0],.09);for(let i=0;i<6;i++){let y=1.25-i*.12;sphere(0,y,0,.38,.045,.11)}bone([-.42,1.2,0],[.42,1.2,0],.055);for(let s of [-1,1]){bone([s*.42,1.2,0],[s*.7,.55,0],.04);bone([s*.7,.55,0],[s*.73,.12,0],.035);bone([s*.16,.48,0],[s*.22,-.45,0],.065);bone([s*.22,-.45,0],[s*.25,-1.2,0],.045);bone([s*.25,-1.2,0],[s*.3,-1.35,.1],.05)}}
else if(type==="heart"){sphere(0,.45,0,.52,.62,.42,0xe34d68);bone([-.12,1.05,0],[-.22,1.45,0],.09);bone([.12,1.05,0],[.25,1.42,0],.09);sphere(-.18,.25,.35,.16,.18,.08,0xff8291);sphere(.18,.25,.35,.16,.18,.08,0xff8291)}
else{sphere(0,.65,0,.5,.7,.28,0xd7a66b);sphere(-.28,.9,.1,.2,.32,.18,0xc95a58);sphere(.28,.9,.1,.2,.32,.18,0xc95a58);sphere(0,.25,.1,.2,.25,.18,0x8a65d1);sphere(0,1.28,0,.18,.22,.18,0xe7c16e)}
scene.add(mesh)}
function init3d(){if(!window.THREE)return;const canvas=$("modelCanvas");scene=new THREE.Scene();scene.background=new THREE.Color(0x020a12);camera=new THREE.PerspectiveCamera(45,1,.1,100);camera.position.set(0,.3,5);renderer=new THREE.WebGLRenderer({canvas,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));scene.add(new THREE.AmbientLight(0x9edfff,1.5));const light=new THREE.PointLight(0x38bfff,2);light.position.set(3,3,4);scene.add(light);makeModel("skeleton");function resize(){const r=canvas.getBoundingClientRect();renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix()}new ResizeObserver(resize).observe(canvas);resize();canvas.addEventListener("pointerdown",e=>{drag=true;lastX=e.clientX;lastY=e.clientY});window.addEventListener("pointerup",()=>drag=false);window.addEventListener("pointermove",e=>{if(drag&&mesh){mesh.rotation.y+=(e.clientX-lastX)*.01;mesh.rotation.x+=(e.clientY-lastY)*.01;lastX=e.clientX;lastY=e.clientY}});function loop(){animId=requestAnimationFrame(loop);if(mesh&&!drag)mesh.rotation.y+=.003;renderer.render(scene,camera)}loop()}
document.querySelectorAll("[data-model]").forEach(b=>b.onclick=()=>makeModel(b.dataset.model));init3d();
fetch("/health").then(r=>r.json()).then(j=>{$("modelName").textContent=" · "+j.model;$("status").textContent=j.api_key_configured?"● ONLINE":"● API KEY MISSING"}).catch(()=>{$("status").textContent="● SERVER ERROR"});
