// The historical "blood" key always denotes the default, Lossless mode.
export const modes={blood:'lossless',balanced:'balanced',aggressive:'aggressive'};
export const labels={blood:'Blood Lossless',balanced:'Blood Balanced',aggressive:'Blood Aggressive',svgo:'SVGO',oxvg:'OXVG'};
export const tools=Object.keys(labels);

// Three passes in different positions for every engine within each batch.
// Each ten-batch cycle balances both positions and immediate predecessors.
export function runOrder(batch,round){
  const offsets=[0,1,4,2,3];
  if(batch%2)offsets.reverse();
  return offsets.map(offset=>tools[(batch+2*round+offset)%tools.length]);
}
