export function createInteraction(){return {id:null,elapsed:0};}
export function cancelInteraction(state){state.id=null;state.elapsed=0;}
export function startInteraction(state,object){
  if(!object?.hold)return false;
  state.id=object.id;state.elapsed=0;return true;
}
// Requires continuous E, current range and closed weapon. A hit or a shot calls
// cancelInteraction and cannot resume until a fresh input.
export function advanceInteraction(state,object,held,ready,dt){
  if(!state.id)return false;
  if(!held||!ready||object?.id!==state.id){cancelInteraction(state);return false;}
  state.elapsed+=dt;
  if(state.elapsed<object.hold)return false;
  cancelInteraction(state);return true;
}
