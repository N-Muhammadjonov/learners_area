// Convert the device's sample rate to 40 ms mono frames without playing
// the microphone locally. A fractional clock handles 44.1 kHz inputs too.
class GroupMic extends AudioWorkletProcessor {
 constructor(){
  super();
  this.buffer=new Int16Array(640);this.offset=0;
  this.clock=0;this.sum=0;this.count=0;
 }
 process(inputs){
  const samples=inputs[0]?.[0];
  if(!samples)return true;
  for(const x of samples){
   this.sum+=x;this.count++;this.clock+=16000;
   if(this.clock<sampleRate)continue;
   this.clock-=sampleRate;
   const value=this.sum/this.count;this.count=this.sum=0;
   this.buffer[this.offset++]=Math.round(32767*Math.max(-1,Math.min(1,value)));
   if(this.offset===640){
    this.port.postMessage(this.buffer.buffer,[this.buffer.buffer]);
    this.buffer=new Int16Array(640);this.offset=0;
   }
  }
  return true;
 }
}
registerProcessor('group-mic',GroupMic);
