import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {boardSquares,matchTitle,opponentSignal} from '../js/play-board.mjs';
import {normalizeActivityNotification} from '../js/services/notification-service.js';

let reply;
const context={self:{postMessage(value){reply=value;}}};
vm.runInNewContext(readFileSync(new URL('../js/solo-worker.js',import.meta.url),'utf8'),context);
function play(history=[],difficulty=null) {
  context.self.onmessage({data:{history,difficulty,token:1}});
  assert.equal(reply.token,1);
  return reply.result;
}
test('the web worker runs the Android engine and reconstructs a reversible chessboard',()=>{
  const start=play();
  assert.equal(start.legalMoves.length,20);
  const cells=boardSquares(start.fen,true);
  assert.equal(cells.length,64);
  assert.equal(cells.filter(c=>c.p).length,32);
  assert.equal(cells[0].square,'a8');
  assert.deepEqual(boardSquares(start.fen,false),cells.reverse());
  assert.throws(()=>boardSquares('8/8/8/bad/8/8/8/8',true));
});
test('both computer levels respond with a legal move and invalid history fails safely',()=>{
  for(const level of ['easy','standard']){
    const moves=['e2e4'];
    assert.ok(play(moves).legalMoves.includes(play(moves,level).move));
  }
  assert.equal(play(['e2e6']),undefined);
  assert.equal(reply.error,true);
});
test('solo checkmate, replay steps and winner match the online board',()=>{
  const mate=play(['f2f3','e7e5','g2g4','d8h4']);
  assert.equal(mate.replay.length,5);
  assert.equal(mate.outcome,'checkmate');
  assert.equal(mate.lastMoveSan,'Qh4#');
  assert.equal(mate.legalMoves.length,0);
  assert.match(matchTitle({status:'finished',winnerUid:'b',result:mate.outcome},'b'),/You won/);
});
test('invitation expiry and side-to-move labels are viewer-specific',()=>{
  const m={status:'pending',invitedUid:'b',expiresAt:Date.now()+10000};
  assert.equal(matchTitle(m,'b'),'Your invitation');
  assert.equal(matchTitle({...m,expiresAt:1},'b'),'Invitation expired');
  const start={whiteUid:'a',blackUid:'b',status:'playing',fen:play().fen};
  assert.equal(matchTitle(start,'a'),'Your move');
  assert.equal(matchTitle(start,'b'),'Opponent’s move');
});
test('only valid account inbox invitations open a game',()=>{
  const id='a'.repeat(64),n={id:'n',type:'CHESS_INVITE',actorId:'b',accountInbox:true,chessMatchId:id};
  assert.equal(normalizeActivityNotification(n).route,'games/chess/'+id);
  assert.equal(normalizeActivityNotification({...n,accountInbox:false}).route,'profile/b');
  assert.equal(normalizeActivityNotification({...n,chessMatchId:'../wrong'}).route,'profile/b');
});
test('reactions come only from an active opponent and cannot contain typed messages',()=>{
  const game={status:'playing',playerIds:['a','b'],whiteUid:'a',blackUid:'b',blackReaction:{emoji:'👍',at:123},whiteReaction:{emoji:'hello',at:124}};
  assert.deepEqual(opponentSignal(game,'a'),game.blackReaction);
  assert.equal(opponentSignal(game,'b'),null);
  assert.equal(opponentSignal(game,'other'),null);
  for (const status of ['finished','pending','canceled']) assert.equal(opponentSignal({...game,status},'a'),null);
});
