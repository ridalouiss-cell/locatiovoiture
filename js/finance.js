/* ════════════════════════════════════════════════
   AYM RENT CAR - FINANCES (cash book)
   Tables: transactions, recurring_expenses (see migrate-finance.sql).
   Rental income is written by the database when a booking is active or
   completed; the owner adds expenses and fixed monthly charges here.
   Uses the dashboard's globals: $, $$, money, SB, AGENCY_ID, CARS, drawChart, toast.
   ════════════════════════════════════════════════ */
const FIN_EXPENSE_CATS=['Carburant','Entretien & réparations','Lavage','Assurance','Crédit / leasing','Visite technique','Vignette & taxes','Loyer','Salaires','Charges agence','Marketing','Commissions','Honoraires','Amendes','Achat de véhicule','Autre dépense'];
const FIN_INCOME_CATS=['Location','Frais supplémentaires','Livraison / récupération','Caution retenue','Autre entrée'];
const FIN_METHODS={cash:'Espèces',card:'Carte',transfer:'Virement',cheque:'Chèque'};
const FIN_ORIGIN={booking:'Réservation',contract:'Contrat',recurring:'Charge fixe'};
let FIN_TX=[],FIN_REC=[],FIN_MONTH=null,FIN_KIND='expense',FIN_ERR=null;

const finMonthKey=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
const finEsc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const finMonthLabel=k=>{const[y,m]=k.split('-').map(Number);const s=new Date(y,m-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'});return s.charAt(0).toUpperCase()+s.slice(1);};

async function loadFinance(){
  FIN_ERR=null;
  if(!SB||!AGENCY_ID){FIN_ERR='Connexion à la base de données indisponible.';return;}
  try{ await SB.rpc('post_recurring_expenses',{p_agency:AGENCY_ID}); }catch(e){ console.warn('[finance] charges fixes',e); }
  const from=new Date(TODAY.getFullYear(),TODAY.getMonth()-11,1);
  const [tx,rec]=await Promise.all([
    SB.from('transactions').select('*').eq('agency_id',AGENCY_ID).gte('op_date',iso(from)).order('op_date',{ascending:false}).order('created_at',{ascending:false}).limit(5000),
    SB.from('recurring_expenses').select('*').eq('agency_id',AGENCY_ID).order('created_at'),
  ]);
  if(tx.error||rec.error){
    const e=tx.error||rec.error; console.error('[finance]',e);
    FIN_ERR=(e.code==='42501'||/permission/i.test(e.message||''))
      ?'Votre compte n’a pas accès aux finances (réservé au propriétaire / gérant).'
      :'Impossible de charger les finances : '+(e.message||'erreur');
    FIN_TX=[];FIN_REC=[];return;
  }
  FIN_TX=tx.data||[];FIN_REC=rec.data||[];
}

async function renderFinance(){
  if(!FIN_MONTH)FIN_MONTH=finMonthKey(TODAY);
  $('#finBody').innerHTML='<div class="empty">Chargement…</div>';
  await loadFinance();
  drawFinance();
}

function drawFinance(){
  const body=$('#finBody');
  if(FIN_ERR){body.innerHTML=`<div class="card"><div class="empty">${finEsc(FIN_ERR)}</div></div>`;return;}
  const month=FIN_TX.filter(t=>t.op_date.slice(0,7)===FIN_MONTH);
  const sum=(arr,k)=>arr.filter(t=>t.kind===k).reduce((s,t)=>s+t.amount,0);
  const inc=sum(month,'income'),exp=sum(month,'expense'),bal=inc-exp;
  const fixed=FIN_REC.filter(r=>r.active).reduce((s,r)=>s+r.amount,0);
  const byCat=k=>{const m={};month.filter(t=>t.kind===k).forEach(t=>m[t.category]=(m[t.category]||0)+t.amount);return Object.entries(m).sort((a,b)=>b[1]-a[1]);};
  const catList=(rows,total)=>rows.length?rows.map(([c,v])=>`<div class="fin-cat"><span>${finEsc(c)}</span><b>${money(v)}</b><i style="width:${total?Math.round(v/total*100):0}%"></i></div>`).join(''):'<div class="empty">Rien ce mois-ci.</div>';
  const isCur=FIN_MONTH===finMonthKey(TODAY);

  // per car (12 months)
  const perCar={};
  FIN_TX.forEach(t=>{ if(!t.car_id)return; const p=perCar[t.car_id]||(perCar[t.car_id]={inc:0,exp:0}); p[t.kind==='income'?'inc':'exp']+=t.amount; });
  const carRows=Object.entries(perCar).map(([id,p])=>({name:carById(id).name,plate:carById(id).plate,...p,net:p.inc-p.exp})).sort((a,b)=>b.net-a.net);

  body.innerHTML=`
    <div class="toolbar">
      <button class="btn btn-ghost" id="finPrev" title="Mois précédent">‹</button>
      <strong class="fin-month">${finMonthLabel(FIN_MONTH)}</strong>
      <button class="btn btn-ghost" id="finNext" title="Mois suivant" ${isCur?'disabled':''}>›</button>
      <div style="flex:1"></div>
      <button class="btn btn-ghost" id="finExport">Exporter (CSV)</button>
      <button class="btn btn-ghost" id="finAddIncome">+ Entrée</button>
      <button class="btn btn-primary" id="finAddExpense">+ Ajouter une dépense</button>
    </div>
    <div class="stat-row">
      ${[
        {ic:'green',label:'Entrées',val:money(inc),sub:month.filter(t=>t.kind==='income').length+' opération(s)'},
        {ic:'red',label:'Sorties',val:money(exp),sub:month.filter(t=>t.kind==='expense').length+' opération(s)'},
        {ic:'gold',label:'Solde du mois',val:(bal<0?'− ':'')+money(Math.abs(bal)),sub:bal>=0?'Bénéfice':'Perte'},
        {ic:'blue',label:'Charges fixes / mois',val:money(fixed),sub:FIN_REC.filter(r=>r.active).length+' charge(s) active(s)'},
      ].map(s=>`<div class="card stat"><div class="stat__ico ico-${s.ic}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg></div><div class="stat__val">${s.val}</div><div class="stat__label">${s.label}</div><div class="stat__sub">${s.sub}</div></div>`).join('')}
    </div>
    <div class="charts-grid">
      <div class="card chart-card"><h3>Bénéfice sur 12 mois</h3><div class="sub">Entrées − sorties (MAD)</div><div class="chart-box"><canvas id="chartFin"></canvas></div></div>
      <div class="card chart-card"><h3>Où part l'argent</h3><div class="sub">Dépenses par catégorie · ${finMonthLabel(FIN_MONTH)}</div>${catList(byCat('expense'),exp)}</div>
    </div>
    <div class="card panel">
      <div class="panel__head"><h3>Opérations · ${finMonthLabel(FIN_MONTH)}</h3></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Date</th><th>Type</th><th>Catégorie</th><th>Libellé</th><th>Voiture</th><th>Paiement</th><th>Montant</th><th></th></tr></thead>
        <tbody>${month.length?month.map(t=>`<tr>
          <td>${fmtFR(t.op_date)}</td>
          <td><span class="badge ${t.kind==='income'?'b-completed':'b-cancelled'}">${t.kind==='income'?'Entrée':'Sortie'}</span></td>
          <td>${finEsc(t.category)}</td>
          <td>${finEsc(t.label||'')}${t.origin!=='manual'?` <span style="color:var(--text-tertiary);font-size:11px">· auto (${FIN_ORIGIN[t.origin]})</span>`:''}</td>
          <td>${t.car_id?finEsc(carById(t.car_id).name):'-'}</td>
          <td>${t.method?FIN_METHODS[t.method]:'-'}</td>
          <td style="font-weight:600;color:${t.kind==='income'?'#16A34A':'#E11D48'}">${t.kind==='income'?'+':'−'} ${money(t.amount)}</td>
          <td>${t.origin==='booking'||t.origin==='contract'?'':`<button class="btn btn-ghost" data-fin-del="${t.id}" title="Supprimer" style="padding:4px 10px">Supprimer</button>`}</td>
        </tr>`).join(''):'<tr><td colspan="8"><div class="empty">Aucune opération ce mois-ci.</div></td></tr>'}</tbody>
      </table></div>
    </div>
    <div class="card panel">
      <div class="panel__head"><h3>Charges fixes</h3><button class="btn btn-primary" id="finAddRec">+ Ajouter une charge fixe</button></div>
      <div class="sub" style="font-size:12px;color:var(--muted);margin:-4px 0 10px">Loyer, salaires, leasing, assurance… ajoutées automatiquement chaque mois aux sorties.</div>
      <div class="table-wrap"><table>
        <thead><tr><th>Libellé</th><th>Catégorie</th><th>Montant</th><th>Jour</th><th>Voiture</th><th>Statut</th><th></th></tr></thead>
        <tbody>${FIN_REC.length?FIN_REC.map(r=>`<tr>
          <td>${finEsc(r.label)}</td><td>${finEsc(r.category)}</td><td>${money(r.amount)}</td><td>le ${r.day_of_month}</td>
          <td>${r.car_id?finEsc(carById(r.car_id).name):'-'}</td>
          <td><span class="badge ${r.active?'b-confirmed':'b-cancelled'}">${r.active?'Active':'En pause'}</span></td>
          <td style="white-space:nowrap"><button class="btn btn-ghost" data-rec-toggle="${r.id}" style="padding:4px 10px">${r.active?'Pause':'Activer'}</button>
              <button class="btn btn-ghost" data-rec-del="${r.id}" style="padding:4px 10px">Supprimer</button></td>
        </tr>`).join(''):'<tr><td colspan="7"><div class="empty">Aucune charge fixe.</div></td></tr>'}</tbody>
      </table></div>
    </div>
    <div class="card panel">
      <div class="panel__head"><h3>Rentabilité par voiture</h3><span class="sub" style="font-size:12px;color:var(--muted)">12 derniers mois</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Voiture</th><th>Entrées</th><th>Dépenses</th><th>Résultat</th></tr></thead>
        <tbody>${carRows.length?carRows.map(c=>`<tr><td>${finEsc(c.name)} <span style="color:var(--text-tertiary);font-size:11px">${finEsc(c.plate||'')}</span></td><td>${money(c.inc)}</td><td>${money(c.exp)}</td><td style="font-weight:600;color:${c.net>=0?'#16A34A':'#E11D48'}">${c.net<0?'− ':''}${money(Math.abs(c.net))}</td></tr>`).join(''):'<tr><td colspan="4"><div class="empty">Pas encore d’opérations liées à une voiture.</div></td></tr>'}</tbody>
      </table></div>
    </div>`;

  // 12-month chart
  const labels=[],incD=[],expD=[];
  for(let i=11;i>=0;i--){
    const d=new Date(TODAY.getFullYear(),TODAY.getMonth()-i,1),k=finMonthKey(d);
    labels.push(d.toLocaleDateString('fr-FR',{month:'short'}));
    const rows=FIN_TX.filter(t=>t.op_date.slice(0,7)===k);
    incD.push(sum(rows,'income'));expD.push(sum(rows,'expense'));
  }
  drawChart('chartFin','bar',{labels,datasets:[
    {label:'Entrées',data:incD,backgroundColor:'#16A34A',borderRadius:5,maxBarThickness:22},
    {label:'Sorties',data:expD,backgroundColor:'#E11D48',borderRadius:5,maxBarThickness:22},
  ]},{plugins:{legend:{position:'bottom',labels:{boxWidth:10}}},scales:{y:{beginAtZero:true,grid:{color:'#F4F4F5'},ticks:{callback:v=>v.toLocaleString('fr-FR')}},x:{grid:{display:false}}}});

  const shift=n=>{const[y,m]=FIN_MONTH.split('-').map(Number);FIN_MONTH=finMonthKey(new Date(y,m-1+n,1));drawFinance();};
  $('#finPrev').onclick=()=>shift(-1);
  $('#finNext').onclick=()=>{if(!isCur)shift(1);};
  $('#finAddExpense').onclick=()=>openTxForm('expense');
  $('#finAddIncome').onclick=()=>openTxForm('income');
  $('#finAddRec').onclick=openRecForm;
  $('#finExport').onclick=()=>exportFinance(month);
  $$('[data-fin-del]',body).forEach(b=>b.onclick=async()=>{
    if(!confirm('Supprimer cette opération ?'))return;
    const {error}=await SB.from('transactions').delete().eq('id',b.dataset.finDel);
    if(error){alert('Suppression impossible : '+error.message);return;}
    toast('Opération supprimée');renderFinance();
  });
  $$('[data-rec-toggle]',body).forEach(b=>b.onclick=async()=>{
    const r=FIN_REC.find(x=>x.id===b.dataset.recToggle);
    const {error}=await SB.from('recurring_expenses').update({active:!r.active}).eq('id',r.id);
    if(error){alert(error.message);return;}
    toast(r.active?'Charge mise en pause':'Charge activée');renderFinance();
  });
  $$('[data-rec-del]',body).forEach(b=>b.onclick=async()=>{
    if(!confirm('Supprimer cette charge fixe ? Les mois déjà enregistrés restent dans les sorties.'))return;
    const {error}=await SB.from('recurring_expenses').delete().eq('id',b.dataset.recDel);
    if(error){alert(error.message);return;}
    toast('Charge supprimée');renderFinance();
  });
}

function finCarOptions(){
  return '<option value="">Aucune / toute l’agence</option>'+CARS.map(c=>`<option value="${c.id}">${finEsc(c.name)}${c.plate&&c.plate!=='-'?' · '+finEsc(c.plate):''}</option>`).join('');
}

function openTxForm(kind){
  FIN_KIND=kind;
  $('#txTitle').textContent=kind==='income'?'Nouvelle entrée':'Nouvelle dépense';
  $('#tx-cat').innerHTML=(kind==='income'?FIN_INCOME_CATS.filter(c=>c!=='Location'):FIN_EXPENSE_CATS).map(c=>`<option>${c}</option>`).join('');
  $('#tx-car').innerHTML=finCarOptions();
  $('#txForm').reset();
  $('#tx-date').value=iso(TODAY);
  $('#txOverlay').classList.add('show');
}
function openRecForm(){
  $('#rec-cat').innerHTML=FIN_EXPENSE_CATS.map(c=>`<option>${c}</option>`).join('');
  $('#rec-car').innerHTML=finCarOptions();
  $('#recForm').reset();
  $('#rec-day').value=1;
  $('#rec-start').value=iso(new Date(TODAY.getFullYear(),TODAY.getMonth(),1));
  $('#recOverlay').classList.add('show');
}

$('#txForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const btn=$('#txForm button[type=submit]');btn.disabled=true;
  const row={agency_id:AGENCY_ID,kind:FIN_KIND,category:$('#tx-cat').value,amount:Math.round(Number($('#tx-amount').value)),
    op_date:$('#tx-date').value,method:$('#tx-method').value||null,label:$('#tx-label').value.trim()||null,
    notes:$('#tx-notes').value.trim()||null,car_id:$('#tx-car').value||null};
  const {error}=await SB.from('transactions').insert(row);
  btn.disabled=false;
  if(error){alert('Enregistrement impossible : '+error.message);return;}
  $('#txOverlay').classList.remove('show');
  FIN_MONTH=row.op_date.slice(0,7);
  toast(FIN_KIND==='income'?'Entrée enregistrée':'Dépense enregistrée');renderFinance();
});
$('#recForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const btn=$('#recForm button[type=submit]');btn.disabled=true;
  const row={agency_id:AGENCY_ID,label:$('#rec-label').value.trim(),category:$('#rec-cat').value,
    amount:Math.round(Number($('#rec-amount').value)),day_of_month:Number($('#rec-day').value),
    method:$('#rec-method').value||null,car_id:$('#rec-car').value||null,starts_on:$('#rec-start').value};
  const {error}=await SB.from('recurring_expenses').insert(row);
  btn.disabled=false;
  if(error){alert('Enregistrement impossible : '+error.message);return;}
  $('#recOverlay').classList.remove('show');
  toast('Charge fixe ajoutée');renderFinance();
});

function exportFinance(rows){
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  const lines=[['Date','Type','Catégorie','Libellé','Voiture','Paiement','Montant (MAD)','Notes'].join(';')]
    .concat(rows.slice().reverse().map(t=>[t.op_date,t.kind==='income'?'Entrée':'Sortie',t.category,t.label,
      t.car_id?carById(t.car_id).name:'',t.method?FIN_METHODS[t.method]:'',(t.kind==='income'?'':'-')+t.amount,t.notes].map(q).join(';')));
  const blob=new Blob(['﻿'+lines.join('\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='finances-'+FIN_MONTH+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
