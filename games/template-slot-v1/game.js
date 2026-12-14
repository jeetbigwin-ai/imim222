// The game UI never calculates payouts or edits balances locally.
(async function(){
  const status=document.querySelector('#status');
  try {
    const host=await window.BWIN999GameSDK.connect();
    const balance=await host.getBalance();
    document.querySelector('#balance').textContent='Balance: '+Number(balance.availableBalance).toFixed(2)+' THB';
    document.querySelector('#spin').addEventListener('click',async()=>{
      status.textContent='Submitting round…';
      try { const result=await host.placeBet(1,crypto.randomUUID()); status.textContent='Round settled: '+result.roundId; const next=await host.getBalance(); document.querySelector('#balance').textContent='Balance: '+Number(next.availableBalance).toFixed(2)+' THB'; }
      catch(error){status.textContent=error.message||'ROUND_FAILED';}
    });
    window.addEventListener('pagehide',()=>{void host.close();},{once:true});
  } catch(error) { status.textContent=error.message||'HOST_CONNECTION_FAILED'; }
})();
