// Browser previews of the standalone Mac app. All times are illustrative.
const scenes = (() => {
  const canvas = document.querySelector('#scene');
  const c = canvas.getContext('2d');
  const gold = '#ffca68', red = '#ff716e', green = '#57ff98', white = '#f5ffff';
  const tau = Math.PI * 2;
  const mono = 'Menlo,Consolas,monospace';
  const rect = (x,y,w,h,color,r=0) => {
    c.fillStyle=color;
    if (!r) return c.fillRect(x,y,w,h);
    c.beginPath(); c.roundRect(x,y,w,h,r); c.fill();
  };
  function text(words,x,y,size,color,face=mono,weight=700,max=885) {
    c.fillStyle=color;
    c.font=weight+' '+size+'px '+face;
    c.fillText(words,x,y,max);
  }
  function ring(x,y,r,color,w=3) {
    c.beginPath(); c.strokeStyle=color; c.lineWidth=w;
    c.arc(x,y,r,0,tau); c.stroke();
  }
  function base(center,edge) {
    const bg=c.createRadialGradient(600,300,12,600,360,650);
    bg.addColorStop(0,center); bg.addColorStop(1,edge);
    rect(0,0,1200,720,bg);
    for(let y=0;y<720;y+=7) rect(0,y,1200,1,'#ffffff09');
  }
  function matrix(t,still) {
    base('#03291b','#000904');
    const chars='01A7F3091Z+8:2<5/4';
    for(let i=0;i<49;i++) {
      const lead=((i*.618034+t*(1+i%3)/12)%1)*1200;
      for(let j=0;j<20;j++) {
        const x=24*i+20,y=lead-j*24;
        if(y<0 || y>735 || (x>136 && x<1064 && y>128 && y<552)) continue;
        c.globalAlpha=(1-j/20)*(Math.abs(x-600)<240 ? .09 : .78);
        text(chars[(i*31+j*7+Math.floor(t*5))%chars.length],x,y,22,j?green:white);
      }
    }
    c.globalAlpha=1;
    rect(136,130,928,422,'#348358',16);
    rect(139,133,922,416,'#03110b',14);
    rect(138,191,924,2,'#348358');
    for(let i=0;i<3;i++) rect(170+i*23,155,12,12,green,6);
    text('POWER.SYS  //  TERMINAL 01',600,163,24,green);
    c.textAlign='left';
    const lines=['> Wake up, Mac...','> Searching for external power...','> Charger not found.','> Follow the white cable.'];
    lines.forEach((line,i)=>{
      const n=still?line.length:Math.floor((t-i*2)*21);
      if(n>=0) text(line.slice(0,n)+(n<line.length?'▌':''),183,234+i*44,35,i===2?white:green);
    });
    c.textAlign='center';
    c.shadowColor=green; c.shadowBlur=20;
    text(t<6&&!still?'LOW POWER':'PLUG IN NOW',600,443,83,green);
    c.shadowBlur=0;
    text('[ CONNECT CHARGER TO EXIT THE LOOP ]',600,510,26,white);
  }
  function mission(t) {
    base('#382013','#0e0909');
    const scan=t<2.6, verified=t>=1.4 && scan;
    const ink=verified?'#85ffbc':t>=5.2?red:gold;
    for (const x of [182,1018]) {
      const dx=x===182?1:-1;
      rect(x,150,dx*80,4,ink); rect(x,150,dx*4,44,ink);
      rect(x,517,dx*80,4,ink); rect(x,477,dx*4,44,ink);
    }
    if(t<8) {
      text(scan?'AGENT IDENTIFICATION':t<5.2?'YOUR MISSION':'FINAL NOTICE',600,158,32,ink);
      if(scan) {
        c.save(); c.translate(600,302); c.rotate(.19);
        c.lineCap='round'; c.strokeStyle=ink; c.lineWidth=5;
        for(let i=1;i<12;i++) {
          c.beginPath(); c.ellipse(0,0,8*i,10*i,0,Math.PI*(.52+i%3*.09),Math.PI*(2.46-i%4*.09)); c.stroke();
        }
        c.restore();
        if(!verified) {
          const y=202+t*145;
          c.shadowColor=gold;c.shadowBlur=24;rect(466,y,268,5,white);c.shadowBlur=0;
        }
      } else {
        rect(386,203,428,202,'#ac8657',20);
        rect(390,207,420,194,'#261d18',18);
        for(let y=218;y<=245;y+=10) rect(416,y,368,5,ink);
        rect(418,258,364,114,'#090807',52);
        for(const x of [486,714]) {
          ring(x,315,45,ink,5); ring(x,315,14,ink,5);
          for(let n=0;n<6;n++){
            const a=n*tau/6+t*4;
            rect(x+30*Math.cos(a)-5,310+30*Math.sin(a),10,10,ink,3);
          }
        }
        for(let i=0;i<13;i++)rect(543+i*9,330,3,i%3?10:21,gold);
        rect(418,381,364,6,ink);
      }
      const title=t<1.4?'Verifying agent…':verified?'Agent verified.':t<5.2?'Plug in your Mac.':'This message will self-destruct.';
      text(title,600,465,52,white,'"DM Sans",sans-serif',800,814);
      text(scan?(verified?'SECURE CHANNEL OPEN':'INCOMING TRANSMISSION'):t<5.2?'YES, EVEN IF IT’S ACROSS THE ROOM.':'IN 15 SECONDS.',600,542,27,ink);
    } else {
      const left=Math.max(0,23-t);
      text('SELF-DESTRUCT',600,182,45,gold);
      c.shadowBlur=24;c.shadowColor='#ff2500';
      text(left?'00:'+left.toFixed(2).padStart(5,'0'):'ABORTED',600,304,137,red);
      c.shadowBlur=0;
      const end=246+708*left/15;
      rect(246,406,708,12,'#5d3a24',6);rect(246,406,end-246,12,gold,6);
      if(left) for(let i=0;i<27;i++) {
        const a=i*2.4, r=(t*160+i*31)%63;
        rect(end+r*Math.cos(a),410+r*Math.sin(a),6,6,i%2?gold:red);
      }
      text(left?'Agent, plug in to disarm.':'Not enough power.',600,495,42,white);
    }
  }
  const pixels=['01100110','11111111','11111111','11111111','01111110','00111100','00011000'];
  function heart(x,y,color) {
    pixels.forEach((row,j)=>[...row].forEach((bit,i)=>{if(bit==='1')rect(x+i*7,y+j*7,7,7,color);}));
  }
  function arcade(t,bonus) {
    base('#211345','#070829');
    for(let i=0;i<65;i++){
      const x=(i*517)%1200,y=(i*163+t*14)%720;
      if(x<178||x>1022)rect(x,y,5,5,i%2?'#89e2ff':'#ff82ce');
    }
    c.beginPath(); c.strokeStyle='#6c4eff75';c.lineWidth=2;
    for(let i=-14;i<=14;i++){c.moveTo(600+i*31,490);c.lineTo(600+i*130,720);}
    for(let i=0;i<=10;i++){const y=490+2.3*i*i;c.moveTo(0,y);c.lineTo(1200,y);}
    c.stroke();
    const left=Math.max(0,15-Math.floor(t));
    const won=bonus!==null && bonus>.48;
    text(won?'CHARGER CONNECTED':left?'CONTINUE?  '+String(left).padStart(2,'0'):'OUT OF JUICE!',600,159,45,won?green:white);
    if(!won){
      if(bonus!==null)rect(467,386,266,18,'#010013',8);
      c.save(); c.translate(600,299+(bonus===null?6*Math.sin(t*4):110*(bonus/.48)**2));
      c.scale(Math.max(.13,Math.abs(Math.cos(t*3.93))),1);
      for(let i=0;i<4;i++) {
        const r=97-i*10;
        for(let y=-r;y<=r;y+=6) {
          const w=Math.floor(Math.sqrt(r*r-y*y)/6)*6;
          rect(-w,y,2*w,6,['#9d4700','#fff38b','#f7990a','#ffcb23'][i]);
        }
      }
      rect(-14,-47,29,94,'#a65405');rect(-28,-32,20,15,'#a65405');rect(-33,36,66,16,'#a65405');
      rect(-9,-47,18,83,'#fff39a');
      c.restore();
    } else text('1UP!',600,310,140,green);
    for(let i=0;i<3;i++)heart(488+i*84,bonus===null?418:425,(i===0&&left)||(won&&i<2)?'#ff5482':'#493568');
    text(won?'EXTRA LIFE!':'INSERT CHARGER TO CONTINUE',600,527,45,won?green:'#ffe474');
  }
  function draw(mode,time,still,bonus=null) {
    c.save();
    c.textBaseline='middle'; c.textAlign='center';
    if(mode==='matrix')matrix(still?8:Math.min(time,11.99),still);
    if(mode==='mission')mission(still?8:time);
    if(mode==='arcade')arcade(still?0:time,bonus);
    c.restore();
  }
  return { draw };
})();
