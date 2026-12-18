// Procedural local sound. No remote assets or loading. Audio is optional and
// never drives simulation; resume() must be invoked via the user's gesture.
const IMPACTS={
  started:[880,.045,.08], opened:[1650,.035,.045], index:[1100,.025,.07],
  collect:[450,.045,.04], seat:[1800,.05,.08], closing:[520,.065,.11],
  ready:[1150,.04,.09], stepRejected:[180,.08,.07], dry:[650,.045,.09],
};
export function createSound(){
  let ctx=null,master=null,noise=null,rainGain=null,enabled=true,ambience=false,volume=.8;
  function updateVolume(){if(master)master.gain.value=enabled ? .8*volume : 0;}
  function setEnabled(value){enabled=value;updateVolume();}
  function setVolume(value){volume=value;updateVolume();}
  async function resume(){
    try{
      if(!ctx){
        if(!globalThis.AudioContext)return false;
        ctx=new globalThis.AudioContext();
        master=ctx.createGain();updateVolume();
        const limiter=ctx.createDynamicsCompressor();
        limiter.threshold.value=-16;limiter.ratio.value=8;
        master.connect(limiter);limiter.connect(ctx.destination);
        noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.65),ctx.sampleRate);
        const data=noise.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        createRain();
      }
      if(ctx.state!=="running")await ctx.resume();
      return true;
    }catch{return false;}
  }
  function createRain(){
    const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*4),ctx.sampleRate);
    const samples=buffer.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
    source.buffer=buffer;source.loop=true;
    filter.type="bandpass";filter.frequency.value=550;filter.Q.value=.5;
    rainGain=ctx.createGain();rainGain.gain.value=ambience ? .055 : 0;
    source.connect(filter);filter.connect(rainGain);rainGain.connect(master);source.start();
  }
  function setAmbience(active){
    ambience=active;
    if(rainGain)rainGain.gain.setTargetAtTime(active ? .055 : 0,ctx.currentTime,.25);
  }
  function channel(pan){
    const node=ctx.createStereoPanner();
    node.pan.value=Math.max(-1,Math.min(1,pan));
    node.connect(master);return node;
  }
  function burst(out,freq,duration,level,type="bandpass",offset=0){
    const now=ctx.currentTime+offset;
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    source.buffer=noise;filter.type=type;filter.frequency.value=freq;filter.Q.value=.8;
    gain.gain.setValueAtTime(Math.max(.001,level),now);
    gain.gain.exponentialRampToValueAtTime(.001,now+duration);
    source.connect(filter);filter.connect(gain);gain.connect(out);
    source.start(now);source.stop(now+duration);return source;
  }
  function tone(out,freq,duration,level){
    const now=ctx.currentTime;
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.frequency.setValueAtTime(freq,now);osc.frequency.exponentialRampToValueAtTime(freq*.48,now+duration);
    gain.gain.setValueAtTime(level,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
    osc.connect(gain);gain.connect(out);osc.start();osc.stop(now+duration);return osc;
  }
  function cue(event,detail,pan=0,distance=0){
    if(!enabled||ctx?.state!=="running")return;
    const name=event==="stepAccepted"?detail:event;
    const spec=IMPACTS[name];if(!spec)return;
    const [freq,duration,level]=spec;
    const out=distance>0?channel(pan):master;
    const volume=level/(1+distance*.12);
    burst(out,freq,duration,volume);
    const tail=tone(out,freq*.58,duration,volume*.35);
    if(out!==master)tail.onended=()=>out.disconnect();
  }
  function shot(pan=0,distance=0){
    if(!enabled||ctx?.state!=="running")return;
    const volume=1/(1+distance*.07),out=channel(pan);
    burst(out,1800,.09,.54*volume,"highpass");
    burst(out,480,.26,.38*volume,"lowpass");
    tone(out,92,.22,.32*volume);
    burst(out,700,.30,.16*volume,"lowpass",.085);
    burst(out,450,.36,.09*volume,"lowpass",.17).onended=()=>out.disconnect();
  }
  function footstep(pan=0,volume=.10){
    if(!enabled||ctx?.state!=="running")return;
    const out=channel(pan);
    burst(out,320,.11,volume,"lowpass").onended=()=>out.disconnect();
    burst(out,1400,.045,volume*.35);
  }
  return {resume,setEnabled,setVolume,setAmbience,cue,shot,footstep};
}
