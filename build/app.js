/* NOTA DE ADAPTAÇÃO (Dr. Thiago): no motor herdado, as chaves `mqls`/`cpmql`/`q` significam AGENDAMENTOS (rótulos já trocados) e `leads` = CONVERSAS INICIADAS. */
"use strict";
const DATA = JSON.parse(document.getElementById('payload').textContent);
const LEADS = DATA.leads, META = DATA.meta, SALES = DATA.sales||[], B = DATA.build;
const TAX = B.tax_factor || 1.0;

/* ---------------- format ---------------- */
const nf0=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0});
const nf1=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1});
const nf2=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const brl=v=>(v==null||!isFinite(v))?'-':'R$ '+nf2.format(v);
const pct=v=>(v==null||!isFinite(v))?'-':nf2.format(v*100)+'%';
const intf=v=>(v==null||!isFinite(v))?'-':nf0.format(v);
const numf=v=>(v==null||!isFinite(v))?'-':nf1.format(v);
const dimf=v=>v==null?'-':String(v);
const norm=s=>(s==null?'':String(s)).trim().toLowerCase();
const brdate=d=>{ if(!d) return '-'; const p=d.split('-'); return p[2]+'/'+p[1]+'/'+p[0]; };
const WD=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
const weekday=d=>{ const dt=new Date(d+'T00:00:00'); return isNaN(dt)?'':WD[dt.getDay()]; };

/* ---------------- date helpers ---------------- */
function pad(n){return String(n).padStart(2,'0');}
function dstr(dt){return dt.getFullYear()+'-'+pad(dt.getMonth()+1)+'-'+pad(dt.getDate());}
function addDays(s,n){const dt=new Date(s+'T00:00:00');dt.setDate(dt.getDate()+n);return dstr(dt);}
const TODAY = B.today || B.date_max;

/* ---------------- STATE ---------------- */
const STATE = {
  page:'geral', from:(()=>{const [y,m]=TODAY.split('-'); return `${y}-${m}-01`;})(), to:TODAY, preset:'mes', tax:true,
  selDays:new Set(),
  mSelC:new Set(), mSelA:new Set(), mSelAd:new Set(),
  mSearchC:'', mSearchA:'', mSearchD:'',
  chMetric:{camp:'cpl', adset:'cpl', ad:'cpl'},
  sort:{}, colw: JSON.parse(localStorage.getItem('dt_colw2')||'{}'),
};
const taxf = ()=> STATE.tax ? TAX : 1;
/* Página de mídia paga: "Leads" = conversas iniciadas do Meta Ads (o CRM não traz campanha). */

/* active date test: selDays override the De/Até range */
function dateActive(d){
  if(!d) return false;
  if(STATE.selDays.size) return STATE.selDays.has(d);
  return (!STATE.from || d>=STATE.from) && (!STATE.to || d<=STATE.to);
}
const leadsActive = ()=> LEADS.filter(l=>dateActive(l.d));
const metaActive  = ()=> META.filter(m=>dateActive(m.d));
/* vendas: registro por COMPRA, filtrado pela data REAL da compra (nunca pela
   data da conversa que originou o contato) — ver build.py::process (sales[]). */
const salesActive = ()=> SALES.filter(s=>dateActive(s.d));

/* ---------------- aggregation ---------------- */
function derive(a){
  const g=a.sp*taxf(), pv=a.pv||0;
  const chk=a.chk||0;
  return {gasto:g, impr:a.im, clicks:a.cl, pv, chk, leads:a.leads, mqls:a.mqls,
    cpm:a.im?g/a.im*1000:null, ctr:a.im?a.cl/a.im:null, cpc:a.cl?g/a.cl:null,
    cr:a.cl?pv/a.cl:null, cpv:pv?g/pv:null,
    convlp:pv?a.leads/pv:null, vischk:pv?chk/pv:null,
    msgs:a.msgs||0, cplt:a.msgs?g/a.msgs:null, prop:a.msgs?a.leads/a.msgs:null,
    cpl:a.leads?g/a.leads:null, cpmql:a.mqls?g/a.mqls:null, tx:a.leads?a.mqls/a.leads:null};
}
/* --------- FUNIL: MQL → Venda (Vendas/Faturamento já ligados via build.py) ---------
   Funil Dr. Thiago: Impressões → Cliques → Conversas Iniciadas → Agendamentos → Vendas → Faturamento.
   `vendas`/`fat`/`receita` vêm de DATA.sales (build.py cruza Conversas × Compradores
   por telefone) — um registro POR COMPRA, na data REAL da compra (nunca a data da
   conversa). `salesActive()` filtra por essa data e se propaga em
   buildAgg/daily/totals junto com fL/fM, acendendo funil, cards, colunas das
   tabelas e Top/Piores anúncios. Agendamentos/Reuniões Realizadas não têm fonte
   neste cliente — ficam null -> "-" até existir lista do comercial. */
const VALOR_CONSULTA=800;   // todo agendamento gera R$ 800 de faturamento; vendas de procedimento somam por cima
function salesOf(a){
  const g=(a?a.sp:0)*taxf();
  const mqls=(a&&a.mqls)||0;
  const agendamentos=(a&&a.mqls)||0, reunioes=(a&&a.reunioes)||0;   // agendamentos = q do CRM; reunioes = CONSULTAS
  const vendas=(a&&a.vendas)||0, fatProc=(a&&a.fat)||0, receitaProc=(a&&a.receita)||0;
  const fat=fatProc+agendamentos*VALOR_CONSULTA, receita=receitaProc+agendamentos*VALOR_CONSULTA;
  const hasAg=agendamentos>0, hasRe=reunioes>0, hasVd=vendas>0, hasFat=fat>0;
  return {
    // MQL → Agendamento
    agendamentos: hasAg?agendamentos:null,
    txag:         hasAg&&mqls?agendamentos/mqls:null,     // agendamentos / MQLs
    cpag:         hasAg?g/agendamentos:null,               // custo por agendamento
    // Agendamento → Reunião Realizada
    reunioes:     hasRe?reunioes:null,
    txnoshow:     hasRe&&hasAg?1-(reunioes/agendamentos):null,  // no-show = 1 - comparecimento
    cprr:         hasRe?g/reunioes:null,                   // custo por reunião realizada
    // Reunião Realizada → Venda
    vendas:       hasVd?vendas:null,
    txvenda:      hasVd&&hasRe?vendas/reunioes:null,       // vendas / reuniões realizadas
    fat:          hasFat?fat:null,
    cac:          hasVd&&vendas?g/vendas:null,
    roas:         hasFat&&g?fat/g:null,
    tm:           hasVd&&vendas?fatProc/vendas:null,
    receita:      hasFat?receita:null,
    roasReceita:  hasFat&&g?receita/g:null,
    tmReceita:    hasVd&&vendas?receitaProc/vendas:null,
    convmql:      hasVd&&mqls?vendas/mqls:null,
  };
}
/* "(sem campanha)"/"(sem conjunto)"/"(sem anúncio)" = registro sem atribuição de
   anúncio (build.py). Continua nos totais, mas não vira linha nas tabelas/legendas
   por campanha/conjunto/anúncio (pedido do cliente). */
const isNoAttrib=k=>/^\(sem (campanha|conjunto|anúncio)\)$/.test(k||'');
function buildAgg(fL,fM,fS,dim){
  const m={};
  const get=k=>m[k]||(m[k]={sp:0,im:0,cl:0,pv:0,chk:0,leads:0,msgs:0,reunioes:0,mqls:0,vendas:0,fat:0,receita:0});
  /* Leads por campanha/conjunto/anúncio = conversas iniciadas reportadas pelo Meta (r.ml):
     a aba Conversas do CRM não traz campanha/anúncio. As conversas do CRM ficam em
     "(sem campanha)" (oculto nas tabelas por dimensão, mas presente nos totais da Geral). */
  fM.forEach(r=>{const a=get(r[dim]); a.sp+=r.sp; a.im+=r.im; a.cl+=r.cl; a.pv+=r.pv; a.chk+=r.ck||0; a.leads+=r.ml||0; a.msgs+=r.ml||0;});
  fL.forEach(r=>{const a=get(r[dim]); a.leads+=r.x?0:1; a.mqls+=r.q; a.reunioes+=r.c||0;});
  fS.forEach(r=>{const a=get(r[dim]); a.vendas+=r.vendas||0; a.fat+=r.fat||0; a.receita+=r.receita||0;});
  return m;
}
function totals(fL,fM,fS){
  let sp=0,im=0,cl=0,pv=0,chk=0,ml=0; fM.forEach(r=>{sp+=r.sp;im+=r.im;cl+=r.cl;pv+=r.pv;chk+=r.ck||0;ml+=r.ml||0;});
  return {sp, im, cl, pv, chk, msgs:ml, leads:fL.filter(r=>!r.x).length, reunioes:fL.reduce((s,r)=>s+(r.c||0),0), mqls:fL.reduce((s,r)=>s+r.q,0),
    vendas:fS.reduce((s,r)=>s+(r.vendas||0),0), fat:fS.reduce((s,r)=>s+(r.fat||0),0),
    receita:fS.reduce((s,r)=>s+(r.receita||0),0)};
}
/* daily aggregation for a source pair. `d` (data da venda) é a data REAL da
   compra (aba Compradores), não a data da conversa — ver build.py::process. */
function daily(fL,fM,fS){
  const days={}; const g=d=>days[d]||(days[d]={d, sp:0,im:0,cl:0,pv:0,chk:0,leads:0,msgs:0,reunioes:0,mqls:0,vendas:0,fat:0,receita:0});
  fM.forEach(r=>{if(!r.d)return; const a=g(r.d); a.sp+=r.sp; a.im+=r.im; a.cl+=r.cl; a.pv+=r.pv; a.chk+=r.ck||0; a.msgs+=r.ml||0;});
  fL.forEach(r=>{if(!r.d)return; const a=g(r.d); a.leads+=r.x?0:1; a.mqls+=r.q; a.reunioes+=r.c||0;});
  fS.forEach(r=>{if(!r.d)return; const a=g(r.d); a.vendas+=r.vendas||0; a.fat+=r.fat||0; a.receita+=r.receita||0;});
  return Object.values(days).sort((a,b)=>a.d<b.d?-1:1);
}


/* ---------------- generic interactive table ---------------- */
/* cfg: {id, cols:[{key,label,type,dim?,heat?:'gasto'|'leads'|'mqls',cls?}], rows:[{k,cells:{}, raw?}],
        total:{}, selectable, selSet, onSelect } */
// medição de texto (canvas) p/ auto-largura de coluna — "caiba o nome inteiro" (dim)
// e auto-ajuste em duplo-clique na borda, como Google Sheets / Looker Studio.
let _measureCtx=null;
function textWidth(s, font){
  if(!_measureCtx) _measureCtx=document.createElement('canvas').getContext('2d');
  _measureCtx.font=font;
  return _measureCtx.measureText(s==null?'':String(s)).width;
}
const fmtStd=(t,v)=> t==='brl'?brl(v):t==='pct'?pct(v):t==='int'?intf(v):t==='num'?numf(v):t==='date'?brdate(v):t==='html'?'':dimf(v);
const FONT_DIM='500 12.5px "Segoe UI",system-ui,-apple-system,Roboto,sans-serif';
const FONT_NUM='12.5px "Segoe UI",system-ui,-apple-system,Roboto,sans-serif';
const FONT_HEAD='700 11px "Segoe UI",system-ui,-apple-system,Roboto,sans-serif';
function autoDimWidth(cfg,c){
  let max=textWidth(c.label||'',FONT_HEAD);
  (cfg.rows||[]).forEach(r=>{ const w=textWidth(fmtStd(c.type,r.cells[c.key]),FONT_DIM); if(w>max) max=w; });
  if(cfg.total && cfg.total[c.key]!=null){ const w=textWidth(fmtStd(c.type,cfg.total[c.key]),FONT_DIM); if(w>max) max=w; }
  return Math.max(140, Math.min(1000, Math.round(max)+34)); // + padding (10+10) + folga p/ seta de ordenação
}
function autoColWidth(cfg,c){
  if(c.type==='dim') return autoDimWidth(cfg,c);
  let max=textWidth(c.label||'',FONT_HEAD);
  (cfg.rows||[]).forEach(r=>{ const w=textWidth(fmtStd(c.type,r.cells[c.key]),FONT_NUM); if(w>max) max=w; });
  if(cfg.total && cfg.total[c.key]!=null){ const w=textWidth(fmtStd(c.type,cfg.total[c.key]),FONT_NUM); if(w>max) max=w; }
  return Math.max(60, Math.min(260, Math.round(max)+24));
}
// largura COMPACTA p/ métricas: cabeçalho (caixa-alta + seta) ou maior valor, o que for maior
function compactWidth(cfg,c){
  let max=textWidth(String(c.label||'').toUpperCase(),FONT_HEAD)+12;   // +12 = seta de ordenação
  const upd=v=>{ const w=textWidth(fmtStd(c.type,v),FONT_NUM); if(w>max) max=w; };
  (cfg.rows||[]).forEach(r=>upd(r.cells[c.key]));
  if(cfg.total && cfg.total[c.key]!=null){ const w=textWidth(fmtStd(c.type,cfg.total[c.key]),'700'+FONT_NUM)*1.05; if(w>max) max=w; }   // total em negrito
  return Math.max(44, Math.min(130, Math.round(max*1.05)+10));   // 10 = padding 4+4 + folga; 1.05 = a fonte real da página pode ser mais larga que a medida
}
function colWidth(cfg,c){ const saved=(STATE.colw[cfg.id]||{})[c.key];
  if(c.type==='dim'){
        // padrão = cabe o nome mais longo; o usuário pode ENCOLHER arrastando a borda
        // (nome cortado com "…", completo no tooltip; duplo-clique = auto-ajustar)
    return saved?Math.max(60,saved):autoDimWidth(cfg,c); }
  if(saved) return saved;
  if(c.w) return c.w;
  if(c.type==='date') return 96;
  if(c.type==='brl'||c.type==='pct'||c.type==='int'||c.type==='num') return compactWidth(cfg,c);
  return 92; }
function renderTable(cfg){
  // band:'l' = colunas travadas à esquerda (position:sticky) na MESMA <table>: um
  // único scroller (.tbl-wrap) move todas as linhas juntas — não há seções
  // independentes que possam sair de sincronia.
  const table=document.getElementById(cfg.id); if(!table) return;
  table.classList.toggle('dt-center', !!cfg.center);   // Mar01: dados centralizados
  const fit=!!cfg.fit;                                  // fit: cabe 100% da largura, sem scroll
  table.classList.toggle('dt-fit', fit);
  const wrapEl=table.closest('.tbl-wrap'); const sL=wrapEl?wrapEl.scrollLeft:0, sT=wrapEl?wrapEl.scrollTop:0;
  const sortState=STATE.sort[cfg.id];
  let rows=cfg.rows.slice();
  if(sortState){ const {key,dir}=sortState; const c=cfg.cols.find(x=>x.key===key);
    rows.sort((a,b)=>{ let va=a.cells[key], vb=b.cells[key];
      if(c && c.type==='dim'){ va=norm(va); vb=norm(vb); return dir==='asc'?(va<vb?-1:va>vb?1:0):(va>vb?-1:va<vb?1:0); }
      va=(va==null||!isFinite(va))?-Infinity:va; vb=(vb==null||!isFinite(vb))?-Infinity:vb;
      return dir==='asc'?va-vb:vb-va; }); }
  const ext={};
  cfg.cols.forEach(c=>{ if(c.heat){ const vs=rows.map(r=>r.cells[c.key]).filter(v=>v!=null&&isFinite(v)); ext[c.key]=[Math.min(...vs),Math.max(...vs)]; }});
  // métricas de custo sempre com "R$" (mesmo em tabelas densas/fit) — % nas de taxa, sem símbolo nas demais
  const fmt=(t,v)=> t==='brl'?brl(v):t==='pct'?pct(v):t==='int'?intf(v):t==='num'?numf(v):t==='date'?brdate(v):t==='html'?(v==null?'-':String(v)):dimf(v);
  const widths=fit?[]:cfg.cols.map(c=>colWidth(cfg,c)); const totalW=widths.reduce((a,b)=>a+b,0);
  // modo fit: dimensão/data com largura fixa; colunas numéricas dividem o resto por igual
  const fitW=c=> c.w?c.w+'px' : c.type==='date'?'74px' : c.type==='dim'?(c.big?'210px':'116px') : '';
  const colgroup='<colgroup>'+cfg.cols.map((c,i)=>{
    const w=fit?fitW(c):(widths[i]+'px'); return `<col${w?` style="width:${w}"`:''}>`;
  }).join('')+'</colgroup>';
  const esc=s=>String(s==null?'':s).replace(/"/g,'&quot;');
  // colunas travadas (sticky): só enquanto o bloco couber em ~70% da largura visível —
  // nome de dimensão NUNCA quebra linha, então se ficar largo demais ele rola junto
  // em vez de cobrir o miolo
  const bandLeft={}; let acc=0, lastBand=-1;
  const wrapW=(wrapEl&&wrapEl.clientWidth)||1200;
  if(!fit) for(let i=0;i<cfg.cols.length;i++){ const c=cfg.cols[i]; if(c.band!=='l') continue;
    if(acc+widths[i]>wrapW*0.7) break; bandLeft[i]=acc; acc+=widths[i]; lastBand=i; }
  const stkCls=(c,i)=>(c.stk?' stk-'+c.stk:'')+(bandLeft[i]!=null?' stk-b':'');
  const stkStyle=i=> bandLeft[i]!=null?`left:${bandLeft[i]}px;`:'';
  const edgeCls=i=> i===lastBand?' stk-edge':'';
  let thead='<thead><tr>'+cfg.cols.map((c,i)=>{
    const sc = sortState&&sortState.key===c.key ? (sortState.dir==='asc'?'sorted-asc':'sorted-desc') : '';
    return `<th class="${c.type==='dim'?'dim ':''}${sc}${stkCls(c,i)}${edgeCls(i)}" style="${stkStyle(i)}" data-k="${c.key}" data-ci="${i}" title="${esc(c.label)}">${c.label}${fit?'':'<span class="rsz"></span>'}</th>`;
  }).join('')+'</tr></thead>';
  // title = valor SEMPRE completo (mesmo em fit, onde a célula pode abreviar/cortar) — passe o mouse p/ ver
  let tbody='<tbody>'+rows.map(r=>{
    const sel = cfg.selectable && cfg.selSet && cfg.selSet.has(r.k);
    const tds=cfg.cols.map((c,i)=>{
      const v=r.cells[c.key]; let bg='';
      if(c.heat && ext[c.key]){ const h=heat(v,ext[c.key][0],ext[c.key][1],c.heat,c.heatInv);
        // célula travada precisa de fundo OPACO (senão o miolo aparece por baixo ao rolar):
        // o heat (translúcido) vira gradiente por cima da cor da superfície
        bg=c.band?`background-image:linear-gradient(${h},${h});`:`background:${h};`; }
      const cls=(c.type==='dim'?'dim':'')+(c.cls&&c.cls(r)?' '+c.cls(r):'')+stkCls(c,i)+edgeCls(i);
      const ttl=c.type==='html'?'':` title="${esc(fmtStd(c.type,v))}"`;
      const inner=fmt(c.type,v);
      return `<td class="${cls}" style="${stkStyle(i)}${bg}"${ttl}>${inner}</td>`;
    }).join('');
    return `<tr class="${sel?'sel':''}" data-k="${encodeURIComponent(r.k)}">${tds}</tr>`;
  }).join('')+'</tbody>';
  let tfoot='';
  if(cfg.total){ tfoot='<tfoot><tr>'+cfg.cols.map((c,i)=>{
    const v=cfg.total[c.key]; const isFirst=i===0&&v==null;
    return `<td class="${c.type==='dim'?'dim':''}${stkCls(c,i)}${edgeCls(i)}" style="${stkStyle(i)}" title="${isFirst?'Total Geral':esc(fmtStd(c.type,v))}">${isFirst?'Total Geral':fmt(c.type,v)}</td>`;
  }).join('')+'</tr></tfoot>'; }
  table.style.width=fit?'100%':totalW+'px';
  table.innerHTML=colgroup+thead+tbody+tfoot;
  if(wrapEl){ wrapEl.scrollLeft=sL; wrapEl.scrollTop=sT; }   // ordenar/filtrar NÃO pode resetar a rolagem
  const cols=table.querySelector('colgroup').children;
  // redimensionar uma coluna travada desloca as travadas seguintes: recalcula o `left`
  // de todas ao vivo (senão sobra um vão por onde as colunas do miolo aparecem)
  const bandIdx=Object.keys(bandLeft).map(Number).sort((a,b)=>a-b);
  const relayoutBand=()=>{ let a=0; bandIdx.forEach(i=>{
    table.querySelectorAll('tr > :nth-child('+(i+1)+')').forEach(el=>{ el.style.left=a+'px'; });
    a+=parseFloat(cols[i].style.width)||0; }); };
  // sort handlers
  table.querySelectorAll('thead th').forEach(th=>{
    th.addEventListener('click',e=>{ if(e.target.classList.contains('rsz'))return;
      const k=th.dataset.k, cur=STATE.sort[cfg.id];
      if(!cur||cur.key!==k) STATE.sort[cfg.id]={key:k,dir:'asc'};
      else if(cur.dir==='asc') STATE.sort[cfg.id]={key:k,dir:'desc'};
      else delete STATE.sort[cfg.id];
      renderTable(cfg);
    });
  });
  // resize handlers (drag right border) -> resize the <col>, grow the table
  if(!fit) table.querySelectorAll('thead th .rsz').forEach(g=>{
    g.addEventListener('mousedown',e=>{ e.preventDefault(); e.stopPropagation();
      const th=g.parentElement, k=th.dataset.k, ci=+th.dataset.ci, x0=e.clientX;
      const w0=cols[ci].offsetWidth, tw0=table.offsetWidth;
      document.body.style.userSelect='none';
      const mv=ev=>{ const nw=Math.max(60,w0+(ev.clientX-x0)); cols[ci].style.width=nw+'px'; table.style.width=(tw0-w0+nw)+'px';
        STATE.colw[cfg.id]=STATE.colw[cfg.id]||{}; STATE.colw[cfg.id][k]=nw; relayoutBand(); };
      const up=()=>{ document.removeEventListener('mousemove',mv); document.removeEventListener('mouseup',up); document.body.style.userSelect=''; localStorage.setItem('dt_colw2',JSON.stringify(STATE.colw)); renderTable(cfg); };
      document.addEventListener('mousemove',mv); document.addEventListener('mouseup',up);
    });
    // duplo-clique na borda = auto-ajustar largura ao conteúdo (como Sheets/Looker)
    g.addEventListener('dblclick',e=>{ e.preventDefault(); e.stopPropagation();
      const th=g.parentElement, k=th.dataset.k, c=cfg.cols.find(x=>x.key===k);
      const nw=autoColWidth(cfg,c);
      STATE.colw[cfg.id]=STATE.colw[cfg.id]||{}; STATE.colw[cfg.id][k]=nw;
      localStorage.setItem('dt_colw2',JSON.stringify(STATE.colw));
      renderTable(cfg);
    });
  });
  // row select
  if(cfg.selectable && cfg.onSelect){
    table.querySelectorAll('tbody tr').forEach(tr=>{
      tr.addEventListener('click',e=>{ cfg.onSelect(decodeURIComponent(tr.dataset.k), e); });
    });
  }
  // hook pós-renderização (roda de novo em CADA re-render, inclusive ao ordenar,
  // pra chips/cores customizados nunca sumirem ao clicar num cabeçalho)
  if(cfg.afterRender) cfg.afterRender(table, rows);
}
/* Heatmap por coluna: cor FIXA por métrica (definida em identidade-visual.css),
   só a OPACIDADE varia com o valor (maior valor = mais vibrante). */
const HEAT_HUE={gasto:'--heat-gasto', leads:'--heat-leads', mqls:'--heat-mqls', roas:'--heat-roas', vendas:'--heat-vendas',
  cpl:'--heat-cpl', cpmql:'--heat-cpmql', cac:'--heat-cac', fat:'--heat-fat'};
function heat(v,lo,hi,kind,inv){
  if(v==null||!isFinite(v)||!HEAT_HUE[kind]) return 'transparent';
  let t=hi===lo?1:Math.max(0,Math.min(1,(v-lo)/(hi-lo)));   // valor único na coluna: cor cheia (antes ficava sem cor)
  if(inv) t=1-t;   // métricas de custo (CPL/CPA/CAC): quanto MENOR, mais vibrante (melhor)
  const c=hx2rgb(cvar(HEAT_HUE[kind]));
  return `rgba(${c[0]},${c[1]},${c[2]},${(0.06+0.5*t).toFixed(3)})`;
}
function toggleSet(set,key,ctrl,others){
  if(ctrl){ set.has(key)?set.delete(key):set.add(key); }
  else { const only=set.has(key)&&set.size===1; set.clear(); if(!only) set.add(key); }
  if(others) others.forEach(s=>s.clear());
}

/* ---------------- Verba mensal & Pace ideal ---------------- */
/* Verba mensal do Meta Ads (R$) digitada pelo usuário — salva em localStorage (dt_budget).
   Pace ideal = (verba − gasto já realizado no mês) ÷ dias restantes do mês (hoje incluso):
   quanto precisa gastar por dia daqui pra frente para fechar exatamente na verba. */
function loadBudget(){ let v=null; try{ v=parseFloat(localStorage.getItem('dt_budget')); }catch(e){}
  if(!(isFinite(v)&&v>0)) v=parseFloat(B.verba_mensal);   // padrão: build/config.json (valem p/ todos); localStorage = simulação local
  return isFinite(v)&&v>0?v:null; }
let BUDGET = loadBudget();
function paceInfo(){
  if(BUDGET==null) return null;
  const [y,m,d]=TODAY.split('-').map(Number);
  const ym=TODAY.slice(0,7), nDias=new Date(y,m,0).getDate();
  const gasto=META.filter(r=>r.d&&r.d.slice(0,7)===ym&&isDRTV(r)).reduce((a,r)=>a+(r.sp||0),0)*taxf();
  const restDias=nDias-d+1, restante=BUDGET-gasto;
  return {gasto, restante, restDias, nDias, pace:restDias>0?Math.max(0,restante)/restDias:null,
          plano:BUDGET/nDias, pctUsado:gasto/BUDGET};
}
function paceSec(){
  const p=paceInfo();
  if(!p) return ['Pace ideal','<a href="#" class="pace-set" onclick="document.getElementById(\'budgetBtn\').click();return false">definir verba</a>'];
  return ['Pace ideal', p.restante<=0?'verba esgotada':brl(p.pace)+'/dia'];
}
function renderBudgetBtn(){
  const b=document.getElementById('budgetBtn'); if(!b) return;
  b.innerHTML='<span class="bud-ic">💰</span> '+(BUDGET==null?'Definir verba mensal':'Meta '+brl(BUDGET)+'/mês')+' <span class="period-caret">▾</span>';
}

/* ---------------- funil ---------------- */
function funnelHTML(steps){ return steps.map(s=>`
    <div class="step ${s[3]?'na':''} ${s[4]||''}"><div class="step-main"><div class="m-label">${s[0]}</div><div class="m-val">${s[1]}</div></div>
    <div class="secs">${s[2].map(x=>x?`<div><span class="s-label">${x[0]}</span><span class="s-val">${x[1]}</span></div>`:'<div></div>').join('')}</div></div>`).join(''); }

/* ---------------- charts ---------------- */
const charts={};
const cvar=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const hx2rgb=h=>{h=(h||'').replace('#','').trim();if(h.length===3)h=h.split('').map(c=>c+c).join('');const n=parseInt(h||'888888',16);return [(n>>16)&255,(n>>8)&255,n&255];};
const CHART_SERIES=['--cc1','--cc2','--cc3','--cc4','--cc5','--cc6','--cc7','--cc8','--cc9','--cc10'];
const chartPalette=()=>CHART_SERIES.map(v=>cvar(v)||'#888888');
const cmuted=()=>cvar('--muted')||'#6B7280', cink=()=>cvar('--ink')||'#1A1D2E', cgrid=()=>cvar('--grid')||'#EEF0F5';
function destroy(id){ if(charts[id]){ charts[id].destroy(); delete charts[id]; } }
function comboChart(id, d, metaOnly){
  destroy(id); const el=document.getElementById(id); if(!el) return;
  const labels=d.map(x=>x.d.slice(5)), mut=cmuted(), gr=cgrid();
  const cLeads=cvar('--chart-leads'), cMqls=cvar('--chart-mqls'), cGasto=cvar('--chart-gasto'), cCpl=cvar('--chart-cpl')||cink(), cCpmql=cvar('--chart-cpmql');
  const bar=(label,data,col)=>({type:'bar',label,data,backgroundColor:col,yAxisID:'y',borderRadius:3,order:3});
  const line=(label,data,col,ord)=>({type:'line',label,data,borderColor:col,backgroundColor:col,yAxisID:'y1',borderWidth:2,pointRadius:2,spanGaps:true,tension:.25,order:ord});
  const g=x=>x.sp*taxf();
  const ds=metaOnly?[
    bar('Conversas (Meta)',d.map(x=>x.leads),cLeads),
    line('Gasto',d.map(x=>+g(x).toFixed(2)),cGasto,1),
    line('CPL',d.map(x=>x.leads?+(g(x)/x.leads).toFixed(2):null),cCpl,0),
  ]:[
    bar('Conversas Totais',d.map(x=>x.msgs),'#8D7B52'),
    bar('Novas Conversas',d.map(x=>x.leads),cLeads),
    bar('Agendamentos',d.map(x=>x.mqls),cMqls),
    line('Gasto',d.map(x=>+g(x).toFixed(2)),cGasto,1),
    line('CPL-T',d.map(x=>x.msgs?+(g(x)/x.msgs).toFixed(2):null),cCpl,0),
    line('CPL-N',d.map(x=>x.leads?+(g(x)/x.leads).toFixed(2):null),'#F0D58E',0),
    line('CPAgd',d.map(x=>x.mqls?+(g(x)/x.mqls).toFixed(2):null),cCpmql,0),
  ];
  charts[id]=new Chart(el,{
    data:{labels, datasets:ds},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{labels:{color:cink(),boxWidth:10,usePointStyle:true,font:{size:11}}},
        tooltip:{callbacks:{label:c=>{const v=c.raw; return c.dataset.label+': '+(c.dataset.yAxisID==='y1'?brl(v):intf(v));}}}},
      scales:{x:{ticks:{color:mut,font:{size:10}},grid:{display:false}},
        y:{position:'left',ticks:{color:mut,font:{size:10}},grid:{color:gr},beginAtZero:true,title:{display:true,text:'Qtd.',color:mut,font:{size:10}}},
        y1:{position:'right',ticks:{color:mut,font:{size:10}},grid:{display:false},beginAtZero:true,title:{display:true,text:'R$',color:mut,font:{size:10}}}}}
  });
}
/* Indicadores por dia (3 gráficos): CPM/CTR · CR/ConvLP · Tx-MQL */
function dailyIndicators(pre, d){
  const labels=d.map(x=>x.d.slice(5)), mut=cmuted(), gr=cgrid();
  const cRed=cvar('--chart-gasto'), cBlue=cvar('--chart-leads'), cYel=cvar('--chart-cpmql'), cGreen=cvar('--bar-q')||'#2F9E44';
  const pc=v=>v==null?null:+(v*100).toFixed(2);
  const ds=d.map(x=>derive(x));
  const base=(extra)=>({responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
    plugins:{legend:{labels:{color:cink(),boxWidth:10,usePointStyle:true,font:{size:11}}},
      tooltip:{callbacks:{label:c=>c.dataset.label+': '+(c.dataset.fmt==='brl'?brl(c.raw):(c.raw==null?'-':numf(c.raw)+'%'))}}},
    scales:Object.assign({x:{ticks:{color:mut,font:{size:10}},grid:{display:false}}},extra)});
  const ln=(label,data,col,axis,fmt)=>({label,data,fmt,borderColor:col,backgroundColor:col,yAxisID:axis,borderWidth:2,pointRadius:3,spanGaps:true,tension:.3});
  const idA=pre+'IndCpm', idB=pre+'IndCr', idC=pre+'IndTx';
  destroy(idA); destroy(idB); destroy(idC);
  let el=document.getElementById(idA);
  if(el) charts[idA]=new Chart(el,{type:'line',data:{labels,datasets:[
      ln('CPM',ds.map(x=>x.cpm==null?null:+x.cpm.toFixed(2)),cRed,'y','brl'),
      ln('CTR',ds.map(x=>pc(x.ctr)),cBlue,'y1','pct')]},
    options:base({y:{position:'left',beginAtZero:true,ticks:{color:mut,font:{size:10},callback:v=>brl(v)},grid:{color:gr}},
      y1:{position:'right',beginAtZero:true,ticks:{color:mut,font:{size:10},callback:v=>numf(v)+'%'},grid:{display:false}}})});
  el=document.getElementById(idB);
  if(el) charts[idB]=new Chart(el,{type:'line',data:{labels,datasets:[
      ln('CPL',ds.map(x=>x.cpl==null?null:+x.cpl.toFixed(2)),cBlue,'y','brl'),
      ln('CPC',ds.map(x=>x.cpc==null?null:+x.cpc.toFixed(2)),cYel,'y','brl')]},
    options:base({y:{beginAtZero:true,ticks:{color:mut,font:{size:10},callback:v=>brl(v)},grid:{color:gr}}})});
  el=document.getElementById(idC);
  if(el) charts[idC]=new Chart(el,{type:'line',data:{labels,datasets:[
      ln('Tx‑Agend.',ds.map(x=>pc(x.tx)),cGreen,'y','pct')]},
    options:base({y:{beginAtZero:true,ticks:{color:mut,font:{size:10},callback:v=>numf(v)+'%'},grid:{color:gr}}})});
}
function hbar(id, items, valFn, colorFn, top, unit){
  destroy(id); const el=document.getElementById(id); if(!el) return;
  unit=unit||'leads';
  let arr=items.slice().sort((a,b)=>valFn(b)-valFn(a)); if(top) arr=arr.slice(0,top);
  const mut=cmuted();
  charts[id]=new Chart(el,{type:'bar', plugins:[barLabels],
    data:{labels:arr.map(x=>x.label), datasets:[{label:unit,data:arr.map(valFn),backgroundColor:arr.map(colorFn||(()=>cvar('--chart-leads'))),borderRadius:3}]},
    options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,layout:{padding:{right:28}},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>intf(c.raw)+' '+unit}}},
      scales:{x:{beginAtZero:true,ticks:{color:mut,precision:0,font:{size:10}},grid:{color:cgrid()}},
              y:{ticks:{color:mut,font:{size:10}},grid:{display:false}}}}});
}
const barLabels={id:'barLabels',afterDatasetsDraw(ch){const{ctx}=ch;ctx.save();ctx.font='600 11px Segoe UI,system-ui';ctx.fillStyle=cmuted();ctx.textBaseline='middle';
  ch.getDatasetMeta(0).data.forEach((el,i)=>{const v=ch.data.datasets[0].data[i]; if(!v)return; ctx.fillText(intf(v),el.x+5,el.y);});ctx.restore();}};
function lineChart(id, d){
  destroy(id); const el=document.getElementById(id); if(!el) return;
  const labels=d.map(x=>x.d.slice(5)), mut=cmuted();
  const cCpmql=cvar('--chart-cpmql'), cCpl=cvar('--chart-cpl')||cink();
  charts[id]=new Chart(el,{type:'line',
    data:{labels,datasets:[
      {label:'CPAGD',data:d.map(x=>x.mqls?+((x.sp*taxf())/x.mqls).toFixed(2):null),borderColor:cCpmql,backgroundColor:cCpmql,borderWidth:2,pointRadius:2,spanGaps:true,tension:.25},
      {label:'CPL',data:d.map(x=>x.leads?+((x.sp*taxf())/x.leads).toFixed(2):null),borderColor:cCpl,backgroundColor:cCpl,borderWidth:2,pointRadius:2,spanGaps:true,tension:.25},
    ]},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{labels:{color:cink(),boxWidth:10,usePointStyle:true,font:{size:10}}},tooltip:{callbacks:{label:c=>c.dataset.label+': '+brl(c.raw)}}},
      scales:{x:{ticks:{color:mut,font:{size:9}},grid:{display:false}},y:{ticks:{color:mut,font:{size:9}},grid:{color:cgrid()},beginAtZero:true}}}});
}

/* Donut de taxa de agendamento: verde = agendou · vermelho = não agendou */
function donutQlf(id, mqls, leads){
  destroy(id); const el=document.getElementById(id); if(!el) return;
  const dsq=Math.max(0,leads-mqls);
  charts[id]=new Chart(el,{type:'doughnut',
    data:{labels:['Agendou','Não agendou'],datasets:[{data:[mqls,dsq],
      backgroundColor:[cvar('--good'),cvar('--bad')],borderColor:cvar('--surface'),borderWidth:2}]},
    options:{responsive:true,maintainAspectRatio:false,cutout:'68%',
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.label+': '+intf(c.raw)+(leads?' ('+pct(c.raw/leads)+')':'')}}}}});
  const el2=document.getElementById('mQlfPct'); if(el2) el2.textContent=pct(leads?mqls/leads:null);
}
/* Métricas plotáveis nos gráficos "por dia" abaixo das tabelas hierárquicas —
   botão de toggle (STATE.chMetric['camp'|'adset'|'ad']) troca qual custo é
   plotado, sem sair do painel. `num`/`den` dizem quais contadores diários
   (spDay/leadDay/mqlDay/vendaDay) formam a razão; `agg` lê o valor já pronto
   (derive/salesOf) pro card da legenda e pro título do painel. */
const CHART_METRICS = {
  cpl:  {label:'CPL',   title:'CPL (custo por conversa)', unit:'conversa', den:'leadDay', aggVal:a=>derive(a).cpl},
};

/* Mar03/Mar10: custo (CPA/CPL/CAC) por dimensão (campanha/conjunto/anúncio) por
   dia — 1 linha por membro. Legenda é um painel HTML próprio (fora do canvas) — a
   legenda NATIVA do Chart.js quebra/trunca nomes longos porque respeita a largura
   do canvas; a nossa não. Formato de cada linha: [quadrado da cor] Nome completo
   da campanha ... valor da métrica ativa. Clique numa linha da legenda OU numa
   linha do gráfico filtra a tabela (selDim); quando a tabela já tem seleção
   (STATE.mSel*), o gráfico plota SÓ as linhas selecionadas (a legenda continua
   listando todas p/ dar pra trocar a seleção). */
function mqlByDimChart(id, fL, fM, fS, agg, dim, selSet){
  destroy(id); const el=document.getElementById(id); const legEl=document.getElementById(id+'Legend');
  const titleEl=document.getElementById(id+'Title');
  if(!el) return;
  const metricKey='cpl', M=CHART_METRICS[metricKey];
  const dimLabel={'camp':'campanha','adset':'conjunto','ad':'anúncio'}[dim]||dim;
  if(titleEl) titleEl.textContent=`${M.title}, por ${dimLabel}, por dia · clique numa linha ou na legenda para filtrar`;
  const days=[...new Set(fM.filter(r=>r.d).map(r=>r.d))].sort();
  // ordena por CPA (melhor primeiro; sem MQL/gasto fica no fim) — ordem estável p/ cor e legenda,
  // independente da métrica ativa no toggle (evita reordenar/recolorir ao trocar de métrica)
  const members=[...new Set(fM.map(r=>r[dim]))].filter(k=>!isNoAttrib(k)).sort((a,b)=>{
    const ca=agg[a]?derive(agg[a]).cpl:null, cb=agg[b]?derive(agg[b]).cpl:null;
    if(ca==null&&cb==null) return 0; if(ca==null) return 1; if(cb==null) return -1; return ca-cb;
  });
  const pal=chartPalette(), mut=cmuted();
  const dimChar={'camp':'C','adset':'A','ad':'D'}[dim]||'C';
  // com seleção ativa nesta MESMA dimensão, o GRÁFICO plota só as linhas selecionadas
  // (a legenda abaixo continua mostrando todos os membros, pra dar pra trocar a seleção)
  const plotMembers = (selSet&&selSet.size) ? members.filter(m=>selSet.has(m)) : members;
  // métrica do gráfico: gasto do dia / (MQLs|Leads|Vendas) do dia, não contagem
  const dsets=plotMembers.map(mv=>{
    const idx=members.indexOf(mv);
    const spDay={}, leadDay={}, mqlDay={}, vendaDay={};
    days.forEach(d=>{spDay[d]=0; leadDay[d]=0; mqlDay[d]=0; vendaDay[d]=0;});
    fM.forEach(r=>{ if(r[dim]===mv && r.d!=null && spDay[r.d]!=null) spDay[r.d]+=r.sp; });
    fM.forEach(r=>{ if(r[dim]===mv && r.d!=null && leadDay[r.d]!=null) leadDay[r.d]+=r.ml||0; });
    fS.forEach(r=>{ if(r[dim]===mv && r.d!=null && vendaDay[r.d]!=null) vendaDay[r.d]+=r.vendas||0; });
    const denDay={leadDay,mqlDay,vendaDay}[M.den];
    const data=days.map(d=> denDay[d]>0 ? +((spDay[d]*taxf())/denDay[d]).toFixed(2) : null);
    const col=pal[idx%pal.length];
    return {label:String(mv), data, borderColor:col, backgroundColor:col, borderWidth:2, pointRadius:2, tension:.25, spanGaps:true};
  });
  charts[id]=new Chart(el,{type:'line',
    data:{labels:days.map(d=>d.slice(5)), datasets:dsets},
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'nearest',intersect:false},
      // clique em qualquer ponto/linha do gráfico filtra igual clicar na linha da tabela
      onClick:(e,act)=>{ if(act.length){ const idx=act[0].datasetIndex;
        if(idx!=null&&dsets[idx]) selDim(dimChar,dsets[idx].label,false); } },
      plugins:{
        legend:{display:false},   // legenda nativa desligada — usamos o painel HTML abaixo
        // tooltip: nome COMPLETO do dataset (nunca o rótulo do eixo X) + valor da métrica ativa.
        // usa array (2 linhas por item) — o Chart.js NUNCA corta/trunca texto do tooltip.
        tooltip:{displayColors:true,
          callbacks:{title:()=>'', label:c=>[c.dataset.label, (c.raw==null?'-':brl(c.raw))+' / '+M.unit]}}
      },
      scales:{x:{ticks:{color:mut,font:{size:9}},grid:{display:false}},
        y:{ticks:{color:mut,font:{size:9},callback:v=>'R$'+nf0.format(v)},grid:{color:cgrid()},beginAtZero:true}}
    }
  });
  // painel de legenda HTML: quadrado da cor | nome completo (1 linha, nunca corta) | valor da métrica ativa
  if(legEl){
    legEl.innerHTML = members.map((mv,idx)=>{
      const col=pal[idx%pal.length];
      const val = agg[mv]!=null ? M.aggVal(agg[mv]) : null;
      const sel = !!(selSet && selSet.has(mv));
      return `<div class="cl-row${sel?' sel':''}" data-mv="${escHtml(mv)}" title="${escHtml(mv)}">`
        +`<span class="cl-swatch" style="background:${col}"></span>`
        +`<span class="cl-name">${escHtml(mv)}</span>`
        +`<span class="cl-val">${brl(val)}</span></div>`;
    }).join('');
    legEl.querySelectorAll('.cl-row').forEach(row=>{
      row.addEventListener('click',()=>selDim(dimChar,row.dataset.mv,false));
    });
  }
}

/* ---------------- KPI cards ---------------- */
function kpiCard(k){ return `<div class="kpi ${k.hero?'hero':''}"><div class="kl"><span>${k.label}</span>${k.pill?`<span class="pill q">${k.pill}</span>`:''}</div><div class="kv">${k.val}</div><div class="ka">${k.aux||''}</div></div>`; }

const NA='<span class="na-tag">sem dado</span>';
/* Funil único (Visão Geral, Relatório e Meta Ads). crm=false: o CRM não tem
   campanha/anúncio, então com filtro de campanha/conjunto/anúncio as etapas do CRM ficam "sem dado". */
function funnelSteps(t,dv,crm){
  const s=salesOf(t), g=dv.gasto;
  return [
    ['Gasto Total', brl(g), [paceSec()], false, 'hl-gasto'],
    ['Impressões', intf(t.im), [null,['CPM',brl(dv.cpm)]]],
    ['Cliques', intf(t.cl), [['CTR',pct(dv.ctr)],['CPC',brl(dv.cpc)]]],
    ['Conversas Totais', intf(t.msgs), [['Msg/Clique',pct(t.cl?t.msgs/t.cl:null)],['CPL-T',brl(dv.cplt)]]],
    ['Novas Conversas', crm?intf(t.leads):NA, [['Novas/Totais',crm?pct(dv.prop):NA],['CPL-N',crm?brl(dv.cpl):NA]], !crm],
    ['Agendamentos', crm?intf(t.mqls):NA, [['Tx‑Agend.',crm?pct(dv.tx):NA],['CPAgd',crm?brl(dv.cpmql):NA]], !crm, 'hl-mql'],
    ['Vendas de Procedimentos', crm&&s.vendas!=null?intf(s.vendas):NA, [['Agend→Venda',crm&&s.vendas!=null&&t.mqls?pct(s.vendas/t.mqls):NA],['CAC',crm&&s.cac!=null?brl(s.cac):NA]], !crm||s.vendas==null],
    ['Faturamento', crm&&s.fat!=null?brl(s.fat):NA, [['ROAS',crm&&s.roas!=null?numf(s.roas):NA],['Ticket',crm&&s.tm!=null?brl(s.tm):NA]], !crm||s.fat==null, 'hl-fat'],
  ];
}
/* ---------------- PAGE 1: Visão Geral ---------------- */
/* IDs dos elementos por página — a Visão Geral e o Relatório compartilham o
   MESMO corpo (renderGeralCore), só mudam os alvos no DOM. */
const GERAL_IDS={funnel:'geralFunnel',kpis2:'geralKpis2',combo:'gCombo',source:'gSource',bucket:'gBucket',plat:'gPlat',prof:'gProf',daily:'gDaily'};
const REL_IDS  ={funnel:'relFunnel', kpis2:'relKpis2', combo:'rCombo',source:'rSource',bucket:'rBucket',plat:'rPlat',prof:'rProf',daily:'rDaily'};
function renderGeral(){ renderGeralCore(GERAL_IDS); }
function renderGeralCore(ids){
  const fL=leadsActive(), fM=metaActive(), fS=salesActive();
  const t=totals(fL,fM,fS), dv=derive(t), g=dv.gasto;
  const leadsAds=fL.filter(l=>l.src==='meta'||l.src==='google');
  const nAds=leadsAds.length, mqlsAds=leadsAds.reduce((s,r)=>s+r.q,0);
  const nOrg=fL.filter(l=>l.src==='org').length;
  const semUtm=fL.filter(l=>!l.utm).length, comUtm=t.leads-semUtm;
  document.getElementById(ids.funnel).innerHTML=funnelHTML(funnelSteps(t,dv,true));
  // ---- Mar05: métricas secundárias mais úteis (não repetem o funil) ----
  const dd=daily(fL,fM,fS), nDays=dd.length||1;
  const adAgg=buildAgg(fL,fM,fS,'ad');
  let topAd=null, bestAd=null, nAdsAtivos=0;
  Object.entries(adAgg).forEach(([ad,a])=>{
    if(isNoAttrib(ad)) return;
    if(a.sp>0) nAdsAtivos++;
    if(topAd==null||a.mqls>topAd.m) topAd={ad,m:a.mqls};
    if(a.mqls>0){ const cq=(a.sp*taxf())/a.mqls; if(bestAd==null||cq<bestAd.v) bestAd={ad,v:cq}; }
  });
  const nCampAtivas=Object.values(buildAgg(fL,fM,fS,'camp')).filter(a=>a.sp>0).length;
  const adShort=s=>{ s=String(s||'—'); return s.length>22?s.slice(0,21)+'…':s; };
  const k2=[
    {label:'Conversas Totais',val:intf(t.msgs),aux:'CPL-T '+brl(dv.cplt)},
    {label:'Novas Conversas',val:intf(t.leads),aux:'CPL-N '+brl(dv.cpl)},
    {label:'Proporção Novas/Totais',val:pct(dv.prop),aux:'novas ÷ totais'},
    {label:'Agendamentos por dia (média)',val:numf(t.mqls/nDays),aux:numf(t.leads/nDays)+' novas conversas/dia'},
    {label:'CPC (link)',val:brl(dv.cpc),aux:intf(t.cl)+' cliques'},
    {label:'Anúncios ativos',val:intf(nAdsAtivos),aux:intf(nCampAtivas)+' campanhas c/ gasto'},
    {label:'Novas → Agendamento',val:pct(dv.tx),aux:'Tx de agendamento'},
  ];
  document.getElementById(ids.kpis2).innerHTML=k2.map(kpiCard).join('');
  comboChart(ids.combo, daily(fL,fM,fS));
  dailyIndicators(ids.combo.charAt(0), dd);
  // por canal
  const srcName={meta:'Meta Ads',google:'Google Ads',org:'WhatsApp (CRM)',outros:'Outros'};
  const bySrc={}; fL.forEach(l=>{const k=srcName[l.src]||l.src; bySrc[k]=(bySrc[k]||0)+1;});
  hbar(ids.source, Object.entries(bySrc).map(([label,leads])=>({label,leads})), x=>x.leads, ()=>cvar('--chart-leads'));
  // por etapa do funil no CRM (verde = agendado)
  const byB={}; fL.forEach(l=>{byB[l.bucket]=byB[l.bucket]||{label:l.bucket,leads:0,q:0}; byB[l.bucket].leads++; byB[l.bucket].q+=l.q;});
  const bArr=Object.values(byB).sort((a,b)=>a.label.localeCompare(b.label,'pt-BR',{numeric:true}));
  hbar(ids.bucket, bArr, x=>x.leads, x=>x.q?cvar('--bar-q'):cvar('--bar-noq'));
  // agendado x não agendado
  const byP={}; fL.forEach(l=>{byP[l.plat]=(byP[l.plat]||0)+1;});
  hbar(ids.plat, Object.entries(byP).map(([label,leads])=>({label,leads})), x=>x.leads, ()=>cvar('--chart-leads'));
  // por dia da semana
  const byPr={}; fL.forEach(l=>{byPr[l.prof]=(byPr[l.prof]||0)+1;});
  const WDO=['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'];
  hbar(ids.prof, WDO.filter(k=>byPr[k]).map(label=>({label,leads:byPr[label]})), x=>x.leads, ()=>cvar('--chart-mqls'), 10);
  // tabela diaria (todos os leads), ultimo dia no topo + heatmap
  const dl=daily(fL,fM,fS).slice().reverse();
  renderTable({id:ids.daily, cols:DAILY_COLS, center:true, fit:true,
    rows:dl.map(x=>{const d=derive(x); return {k:x.d, cells:dailyCells(x,d)};}),
    total:(()=>{const d=derive(t);return dailyCells({...t,d:null},d,true);})(),
    selectable:true, selSet:STATE.selDays,
    onSelect:(k,e)=>{ toggleSet(STATE.selDays,k,e&&(e.ctrlKey||e.metaKey)); syncDateInputs(); renderAll(); },
  });
}
/* ---------------- PAGE 3: Relatório ----------------
   Espelha a Visão Geral (renderGeralCore com IDs próprios) e, abaixo, acrescenta
   Top Anúncios · Piores Anúncios · Briefing do Gestor. */
const AD_LINKS = DATA.ad_links || {};
const SAMPLE_MIN_SPEND = (B.sample_min_spend!=null?B.sample_min_spend:100);
const SAMPLE_MIN_MQLS  = (B.sample_min_mqls!=null?B.sample_min_mqls:3);
const escHtml=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

/* ---- Metas & parâmetros (painel editável) — ajusta cores/amostra AO VIVO ----
   Defaults vêm do build.py; o usuário edita no painel (persistido em
   localStorage 'dt_metas') e as tabelas de anúncio recoram CPA/CAC e reavaliam
   a amostra na hora. Meta null = "não definida" (métrica fica sem cor). */
const METAS_DEFAULT = {
  cpmql: (B.meta_cpmql!=null?B.meta_cpmql:null),
  cac:   (B.meta_cac!=null?B.meta_cac:null),
  volMin:(B.volume_min_amostral!=null?B.volume_min_amostral:SAMPLE_MIN_MQLS),
  nDias: (B.n_dias_corte!=null?B.n_dias_corte:5),
};
function loadMetas(){
  let saved={}; try{ saved=JSON.parse(localStorage.getItem('dt_metas')||'{}'); }catch(e){}
  const m={...METAS_DEFAULT};
  ['cpmql','cac'].forEach(k=>{ if(saved[k]!=null&&isFinite(saved[k])) m[k]=saved[k]; else if(k in saved && saved[k]===null) m[k]=null; });
  if(saved.volMin!=null&&isFinite(saved.volMin)&&saved.volMin>=1) m.volMin=saved.volMin;
  if(saved.nDias!=null&&isFinite(saved.nDias)&&saved.nDias>=1) m.nDias=saved.nDias;
  return m;
}
const METAS = loadMetas();
function saveMetas(){ try{ localStorage.setItem('dt_metas', JSON.stringify(METAS)); }catch(e){} }
/* código de cor de um CUSTO vs meta (menor=melhor): verde ≤ meta; amarelo até
   meta×1,3 (atenção); vermelho acima (teto). Meta não definida => sem cor. */
function metaColorClass(v, meta){
  if(meta==null||v==null||!isFinite(v)||!isFinite(meta)||meta<=0) return '';
  if(v<=meta) return 'mc-green';
  if(v<=meta*1.3) return 'mc-yellow';
  return 'mc-red';
}

function adLinkCell(name){ const u=AD_LINKS[name];
  return u?`<a class="rel-adlink" href="${escHtml(u)}" target="_blank" rel="noopener">Abrir ▸</a>`:'<span class="rel-adlink off">—</span>'; }

/* ad -> (campanha, conjunto) dominantes por gasto no Meta (fallback: lead).
   Um anúncio pode rodar em mais de uma campanha/conjunto; fica com a combinação
   de maior gasto. */
function adStructMap(fM,fL){
  const acc={};
  fM.forEach(r=>{ const byCamp=acc[r.ad]=acc[r.ad]||{};
    const byAdset=byCamp[r.camp]=byCamp[r.camp]||{};
    byAdset[r.adset]=(byAdset[r.adset]||0)+r.sp; });
  const out={};
  Object.entries(acc).forEach(([ad,byCamp])=>{
    let best=null;
    Object.entries(byCamp).forEach(([camp,byAdset])=>{
      Object.entries(byAdset).forEach(([adset,sp])=>{
        if(!best||sp>best.sp) best={camp,adset,sp};
      });
    });
    out[ad]={camp:best.camp,adset:best.adset};
  });
  fL.forEach(r=>{ if(!out[r.ad]) out[r.ad]={camp:r.camp,adset:r.adset}; });
  return out;
}
/* amostra relevante para JULGAR o anúncio (senão: "Em observação"). O limiar de
   MQLs vem do painel de metas (volume mínimo amostral), editável ao vivo. */
/* Agendamentos não têm atribuição por anúncio: o volume amostral usa o maior entre conversas (Meta) e agendamentos. */
function adSampleOk(a){ return a.sp>=SAMPLE_MIN_SPEND && Math.max(a.mqls,a.leads)>=METAS.volMin; }
/* qualidade pelo resultado MAIS PROFUNDO disponível (venda>reunião>agendamento>MQL>lead):
   tier alto = etapa mais profunda; dentro do tier, mais volume e menor custo = melhor. */
function adQuality(a){
  const d=derive(a), s=salesOf(a);
  if(s.vendas!=null)        return {tier:4, vol:s.vendas,       cost:s.cac==null?Infinity:s.cac};
  if(s.reunioes!=null)      return {tier:3, vol:s.reunioes,     cost:s.cprr==null?Infinity:s.cprr};
  if(s.agendamentos!=null)  return {tier:2, vol:s.agendamentos, cost:s.cpag==null?Infinity:s.cpag};
  if(a.mqls>0)              return {tier:1, vol:a.mqls,         cost:d.cpmql==null?Infinity:d.cpmql};
  return                           {tier:0, vol:a.leads,        cost:d.cpl==null?Infinity:d.cpl};
}
function cmpBest(a,b){ const qa=adQuality(a), qb=adQuality(b);   // <0 => a antes (melhor)
  if(qa.tier!==qb.tier) return qb.tier-qa.tier;
  if(qa.vol!==qb.vol)   return qb.vol-qa.vol;
  return qa.cost-qb.cost; }

/* 22 colunas pedidas pelo cliente + coluna própria de Status (amostra).
   Anúncio/Status ficam FIXOS à esquerda e Link FIXO à direita (position:sticky
   em .rel-adt), então dão pra ver sem rolar lateralmente — só as métricas do
   meio rolam. Larguras em px casam com o CSS (.rel-adt .stk-*). */
const AD_COLS=[
  {k:'ad',label:'Anúncio',dim:true,stk:'l1'},{k:'status',label:'Status',dim:true,stk:'l2'},
  {k:'camp',label:'Campanha',dim:true},{k:'adset',label:'Conjunto',dim:true},
  {k:'gasto',label:'Gasto'},{k:'im',label:'Impr.'},{k:'cpm',label:'CPM'},{k:'ctr',label:'CTR'},
  {k:'leads',label:'Conversas'},{k:'cpl',label:'CPL'},
  {k:'link',label:'Link',dim:true,stk:'r'},
];
function adRowCells(ad,a,struct){
  const d=derive(a), s=salesOf(a);
  return {ad, camp:struct.camp, adset:struct.adset,
    gasto:d.gasto, im:a.im, cpm:d.cpm, ctr:d.ctr,
    leads:a.leads, cpl:d.cpl, mqls:a.mqls, tx:d.tx, cpmql:d.cpmql,
    convmql:s.convmql, vendas:s.vendas, cac:s.cac, fat:s.fat, roas:s.roas,
    link:adLinkCell(ad),
    _cpmql:d.cpmql, _cac:s.cac, status:null};   // valores crus p/ colorir vs meta
}
const statusChip=obs=>obs?'<span class="rel-chip c-yellow">Em observação</span>':'<span class="rel-chip c-green">Avaliável</span>';
function relRenderAdTable(id,list){
  const el=document.getElementById(id); if(!el) return;
  const cols=[
    {key:'ad',label:'Anúncio',type:'dim',big:true,stk:'l1'},{key:'status',label:'Status',type:'dim',w:140},
    {key:'camp',label:'Campanha',type:'dim',big:true},{key:'adset',label:'Conjunto',type:'dim',big:true},
    {key:'gasto',label:'Gasto',type:'brl'},{key:'im',label:'Impr.',type:'int'},
    {key:'cpm',label:'CPM',type:'brl'},{key:'ctr',label:'CTR',type:'pct'},
    {key:'leads',label:'Conversas',type:'int'},{key:'cpl',label:'CPL',type:'brl'},
    {key:'link',label:'Link',type:'html',w:90,stk:'r'},
  ];
  const rows=list.map(item=>{
    const cells=adRowCells(item.ad,item.a,item.struct);
    cells.status='';  // placeholder textual; o chip real entra via afterRender
    return {k:item.ad, cells, _obs:item.obs, _cpmql:cells._cpmql, _cac:cells._cac};
  });
  renderTable({
    id, cols, rows, center:true,   // Mar10: só as MÉTRICAS centralizam; dim fica à esquerda (CSS .dt-center)
    // roda em TODA renderização (inclusive ao ordenar por um cabeçalho) — chip de
    // status e cores de meta (CPA/CAC) nunca mais somem ao clicar pra ordenar
    afterRender:(table,sortedRows)=>{
      table.querySelectorAll('tbody tr').forEach((tr,idx)=>{
        const item=sortedRows[idx]; if(!item) return;
        const tds=tr.querySelectorAll('td');
        cols.forEach((c,ci)=>{
          if(ci>=tds.length) return;
          const td=tds[ci];
          if(c.key==='status') td.innerHTML=statusChip(item._obs);
          if(c.key==='cpmql'){ const mc=metaColorClass(item._cpmql,METAS.cpmql); if(mc) td.classList.add(mc); }
          if(c.key==='cac'){ const mc=metaColorClass(item._cac,METAS.cac); if(mc) td.classList.add(mc); }
        });
      });
    }
  });
}

function relBriefKey(){ if(STATE.selDays.size) return null; return STATE.preset||null; }

/* Nota de saúde do funil: cor por faixa (mesmas faixas de build/relatorio_lib.py::_classificacao) */
function healthClass(nota){
  if(nota==null) return 'rh-none';
  if(nota>=8) return 'rh-excelente';
  if(nota>=6.5) return 'rh-saudavel';
  if(nota>=5) return 'rh-atencao';
  if(nota>=3) return 'rh-critico';
  return 'rh-critico-grave';
}

function renderHealthBadge(ns){
  if(!ns) return '';
  const cls=healthClass(ns.nota);
  const notaTxt = ns.nota==null ? '—/10' : nf1.format(ns.nota)+'/10';
  const prov = ns.provisoria ? '<span class="rh-prov">Nota provisória</span>' : '';
  const motivo = ns.motivo ? `<p class="rh-motivo">${ns.motivo}</p>` : '';
  const subnotas = ns.subnotas ? Object.entries(ns.subnotas)
    .map(([k,v])=>`<span class="rh-sub">${k.replace(/_/g,' ')}: ${v==null?'—':nf1.format(v)}</span>`).join('') : '';
  return `<div class="rel-health ${cls}">
    <div class="rh-top"><span class="rh-nota">${notaTxt}</span><span class="rh-classe">${ns.classificacao||''}</span>${prov}</div>
    ${motivo}
    <div class="rh-subs">${subnotas}</div>
  </div>`;
}

function renderWhatsappBlock(texto){
  if(!texto) return '';
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return `<div class="rel-wa">
    <div class="rel-wa-head"><b>Bloco para copiar (WhatsApp)</b>
      <button type="button" class="rel-wa-copy" onclick="copyWhatsappBlock(this)">Copiar</button>
    </div>
    <pre class="rel-wa-box" id="relWaText">${esc(texto)}</pre>
  </div>`;
}

function copyWhatsappBlock(btn){
  const el=document.getElementById('relWaText'); if(!el) return;
  const text=el.textContent;
  const done=()=>{ const old=btn.textContent; btn.textContent='Copiado!'; setTimeout(()=>{btn.textContent=old;},1500); };
  if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(done).catch(()=>fallbackCopy(text,done)); }
  else fallbackCopy(text,done);
}
function fallbackCopy(text,done){
  const ta=document.createElement('textarea'); ta.value=text; ta.style.position='fixed'; ta.style.opacity='0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); done(); }catch(e){}
  document.body.removeChild(ta);
}

const QUAD_TITLES={
  quadro1_resumo:'1 · Resumo executivo e saúde do funil',
  quadro2_diagnostico:'2 · Diagnóstico do funil',
  quadro3_campeoes:'3 · Campanhas, estruturas e anúncios campeões',
  quadro4_acoes:'4 · Ações priorizadas',
};

function renderRelBrief(){
  const wrap=document.getElementById('relBrief'), stampEl=document.getElementById('relBriefStamp');
  const bf=DATA.briefings||{}, per=bf.periodos||{}, key=relBriefKey();
  stampEl.textContent = bf.generated_at ? `Insights gerados por IA · última atualização ${bf.generated_at} · atualiza 1×/dia (23h59 BRT)` : '';
  if(!Object.keys(per).length){
    wrap.innerHTML='<div class="rel-brief-empty">Os insights por IA ainda não foram gerados. São atualizados automaticamente 1×/dia.</div>'; return; }
  if(!key || !per[key]){
    wrap.innerHTML='<div class="rel-brief-empty">Insights disponíveis para os períodos predefinidos (Hoje, Ontem, 3, 7, 14, 30 dias, Este mês, Mês passado, Todo período). Selecione um desses no seletor de período.</div>'; return; }
  const item=per[key];

  // Schema novo (4 quadrantes + nota de saúde + bloco WhatsApp)
  const temQuadrantes = item.quadro1_resumo || item.quadro2_diagnostico || item.quadro3_campeoes || item.quadro4_acoes;
  if(temQuadrantes){
    const quads = Object.keys(QUAD_TITLES).map(k=>
      `<div class="rel-quad-card"><h4>${QUAD_TITLES[k]}</h4><div class="rel-quad-body rel-brief">${item[k]||'<p>—</p>'}</div></div>`
    ).join('');
    wrap.innerHTML = renderHealthBadge(item.nota_saude) + renderWhatsappBlock(item.whatsapp) +
      `<div class="rel-quad-grid">${quads}</div>`;
    return;
  }

  // Fallback: schema antigo (bloco único de html/texto), enquanto a última
  // geração real ainda não tiver rodado no novo formato.
  wrap.innerHTML = item.html || item.texto || '<div class="rel-brief-empty">Sem conteúdo.</div>';
}

/* Top Anúncios (separado p/ recolorir sem re-renderizar os gráficos quando o
   usuário edita as metas). Considera todos os leads + gasto do período.
   Mar10: NÃO força um número fixo de linhas preenchendo com anúncios sem
   resultado — mostra TODOS os anúncios com gasto (ordenados: campeões com
   amostra relevante primeiro, depois pela qualidade). Só os que têm amostra
   relevante (adSampleOk) recebem o status "Avaliável" (campeão); o resto fica
   "Em observação" — o pill do título mostra quantos são campeões DE quantos
   anúncios no total, pra não sugerir que 10 linhas = 10 vencedores. */
function renderRelAds(){
  const fL=leadsActive(), fM=metaActive(), fS=salesActive();
  const struct=adStructMap(fM,fL);
  const agg=buildAgg(fL,fM,fS,'ad');
  const pool=Object.entries(agg).filter(([ad,a])=>a.sp>0&&!isNoAttrib(ad)).map(([ad,a])=>({ad, a, struct:struct[ad]||{camp:'—',adset:'—'}}));

  const all=pool.slice().sort((x,y)=>{ const sx=adSampleOk(x.a), sy=adSampleOk(y.a);
    if(sx!==sy) return sx?-1:1; return cmpBest(x.a,y.a); })
    .map(it=>({...it, obs:!adSampleOk(it.a)}));
  const champs=all.filter(it=>!it.obs).length;

  relRenderAdTable('relTop',all);
  document.getElementById('relTopCount').textContent =
    champs+' '+(champs===1?'campeão':'campeões')+' de '+all.length+' anúncio'+(all.length===1?'':'s')+' com gasto';
}

/* nota de referência do painel de metas (mostra as metas ativas + legenda de cor) */
function renderMetasNote(){
  const el=document.getElementById('relMetasNote'); if(!el) return;
  const cpmql=METAS.cpmql==null?'<b>não definida</b>':('<b>'+brl(METAS.cpmql)+'</b>');
  const cac=METAS.cac==null?'<b>não definida</b>':('<b>'+brl(METAS.cac)+'</b>');
  const semMeta=(METAS.cpmql==null||METAS.cac==null);
  el.innerHTML=`Referência ativa — Meta CPA: ${cpmql} · Meta CAC: ${cac} · Amostra mínima: <b>${intf(METAS.volMin)} agend.</b> · Corte após <b>${intf(METAS.nDias)} dias</b> acima do teto. `
    +(semMeta?'Preencha as metas para colorir CPA/CAC nas tabelas de anúncio.':'')
    +' Código de cor (CPA/CAC): <span class="mc-lg mc-green">verde ≤ meta</span> <span class="mc-lg mc-yellow">amarelo até +30%</span> <span class="mc-lg mc-red">vermelho acima</span>.';
}
function syncMetasInputs(){
  const set=(id,v)=>{ const el=document.getElementById(id); if(el) el.value=(v==null?'':v); };
  set('metaCpmql',METAS.cpmql); set('metaCac',METAS.cac); set('metaVolMin',METAS.volMin); set('metaNdias',METAS.nDias);
  renderMetasNote();
}

function renderRelatorio(){
  renderGeralCore(REL_IDS);   // espelho da Visão Geral (funil, KPIs, gráficos, tabela diária)

  // cabeçalho do período
  const pr=PRESETS.find(p=>p[0]===STATE.preset);
  document.getElementById('relPeriodName').textContent = STATE.selDays.size?'Dias selecionados':(pr?pr[1]:'Personalizado');
  let rangeTxt='';
  if(STATE.from&&STATE.to){ const nD=Math.round((new Date(STATE.to+'T00:00:00')-new Date(STATE.from+'T00:00:00'))/86400000)+1;
    rangeTxt=`${brdate(STATE.from)} a ${brdate(STATE.to)}`+(nD>0?` · ${nD} dia${nD>1?'s':''}`:''); }
  document.getElementById('relPeriodRange').textContent=rangeTxt;

  renderMetasNote();
  renderRelAds();
  renderRelBrief();
}

/* colunas padrão das tabelas de heatmap por dia (ordem pedida) */
const DAILY_COLS=[
  {key:'date',label:'Data',type:'date'},{key:'wd',label:'Dia',type:'dim',w:70},
  {key:'gasto',label:'Gasto',type:'brl',heat:'gasto'},{key:'cpm',label:'CPM',type:'brl'},{key:'ctr',label:'CTR',type:'pct'},
  {key:'msgs',label:'MSGs Totais',type:'int'},{key:'cplt',label:'CPL-T',type:'brl'},
  {key:'leads',label:'MSGs Novas',type:'int',heat:'leads'},{key:'cpl',label:'CPL-N',type:'brl',heat:'cpl',heatInv:true},
  {key:'mqls',label:'AGD',type:'int',heat:'mqls'},{key:'tx',label:'Tx AGD',type:'pct'},{key:'cpmql',label:'CPAGD',type:'brl',heat:'cpmql',heatInv:true},
  {key:'vendas',label:'Vendas',type:'int',heat:'vendas'},{key:'cac',label:'CAC',type:'brl',heat:'cac',heatInv:true},
  {key:'fat',label:'Fat.',type:'brl',heat:'fat'},{key:'roas',label:'ROAS',type:'num',heat:'roas'},
];
const META_DAILY_COLS=DAILY_COLS;   // mesma tabela diária da Visão Geral
function dailyCells(x,d,isTotal){
  const s=salesOf(x);
  return {date:isTotal?null:x.d, wd:isTotal?'':weekday(x.d), gasto:d.gasto, cpm:d.cpm, ctr:d.ctr, cl:x.cl,
    msgs:x.msgs, cplt:d.cplt, leads:x.leads, cpl:d.cpl, prop:d.prop,
    mqls:x.mqls, tx:d.tx, cpmql:d.cpmql, reunioes:x.reunioes||0,
    vendas:s.vendas, cac:s.cac, fat:s.fat, receita:s.receita, roas:s.roas};
}

/* campo de busca + botão "Limpar filtro" de cada tabela hierárquica (Campanha/
   Conjunto/Anúncio): busca filtra as LINHAS da própria tabela (substring no nome,
   normalizado); "Limpar filtro" reseta a busca E a seleção cruzada (mSelC/A/Ad)
   daquela dimensão. O botão fica "ativo" (cor de destaque) quando há busca OU
   seleção aplicada, pra sinalizar que a tabela não está no estado padrão. */
const TBL_TOOLS=[
  {inId:'tCampSearch', btnId:'tCampClear', sKey:'mSearchC', selKey:'mSelC'},
  {inId:'tAdsetSearch', btnId:'tAdsetClear', sKey:'mSearchA', selKey:'mSelA'},
  {inId:'tAdSearch', btnId:'tAdClear', sKey:'mSearchD', selKey:'mSelAd'},
];
function updateTblToolsUI(){
  TBL_TOOLS.forEach(sp=>{
    const inp=document.getElementById(sp.inId), btn=document.getElementById(sp.btnId);
    if(inp && inp.value!==STATE[sp.sKey]) inp.value=STATE[sp.sKey];
    if(btn) btn.classList.toggle('active', !!STATE[sp.sKey] || !!STATE[sp.selKey].size);
  });
}

/* ---------------- PAGE 2: Meta Ads ---------------- */
/* Mar04: considera TODOS os leads e TODO o gasto de todas as fontes de tráfego
   (sem filtrar por atribuição). Hoje só há Meta; quando vier google/tiktok/orgânico
   etc., já entram automaticamente. */
const isDRTV=r=>/drtv/i.test(r.camp||'');   // página Meta Ads: só campanhas com DRTV no nome (Visão Geral mostra tudo)
function metaScope(ex){ let fL=[], fM=metaActive().filter(isDRTV), fS=[];   // 100% aba Meta Ads: sem cruzar com CRM/Vendas
  if(ex!=='C'&&STATE.mSelC.size){ fL=fL.filter(r=>STATE.mSelC.has(r.camp)); fM=fM.filter(r=>STATE.mSelC.has(r.camp)); fS=fS.filter(r=>STATE.mSelC.has(r.camp)); }
  if(ex!=='A'&&STATE.mSelA.size){ fL=fL.filter(r=>STATE.mSelA.has(r.adset)); fM=fM.filter(r=>STATE.mSelA.has(r.adset)); fS=fS.filter(r=>STATE.mSelA.has(r.adset)); }
  if(ex!=='D'&&STATE.mSelAd.size){ fL=fL.filter(r=>STATE.mSelAd.has(r.ad)); fM=fM.filter(r=>STATE.mSelAd.has(r.ad)); fS=fS.filter(r=>STATE.mSelAd.has(r.ad)); }
  return {fL,fM,fS}; }
/* selecao multipla: Ctrl adiciona (OR) sem sumir as demais linhas; clique simples troca a ancora */
function selDim(dim,key,ctrl){
  const sets={C:STATE.mSelC,A:STATE.mSelA,D:STATE.mSelAd}, s=sets[dim];
  if(ctrl){ s.has(key)?s.delete(key):s.add(key); }
  else { const sole=s.has(key)&&s.size===1&&!Object.entries(sets).some(([k2,x])=>k2!==dim&&x.size);
    Object.values(sets).forEach(x=>x.clear()); if(!sole) s.add(key); }
  renderMeta();
}
function renderMeta(){
  const F=metaScope(null), fM=F.fM;   // tabelas/gráficos por campanha·conjunto·anúncio = 100% Meta Ads
  const crmOn=!(STATE.mSelC.size||STATE.mSelA.size||STATE.mSelAd.size);   // CRM não tem campanha/anúncio
  const fL=crmOn?leadsActive().filter(l=>l.o):[], fS=crmOn?salesActive():[];
  const t=totals(fL,fM,fS), dv=derive(t), g=dv.gasto;
  document.getElementById('metaFunnel').innerHTML=funnelHTML(funnelSteps(t,dv,crmOn));
  const mn=document.getElementById('metaNote'); if(mn) mn.textContent='';
  comboChart('mCombo', daily(fL,fM,fS));
  // Conversas e gasto por anúncio (Top 10) — só Meta Ads
  const adAggM=buildAgg(fL,fM,fS,'ad');
  const byAd=Object.entries(adAggM).filter(([ad])=>!isNoAttrib(ad));
  hbar('mMqlAd', byAd.map(([label,a])=>({label,leads:a.leads})), x=>x.leads, ()=>cvar('--chart-mqls'), 10, 'Conversas');
  hbar('mGastoAd', byAd.map(([label,a])=>({label,leads:+(a.sp*taxf()).toFixed(2)})), x=>x.leads, ()=>cvar('--chart-gasto'), 10, 'R$');
  const topRows=byAd.map(([ad,a])=>{const d=derive(a);
    return {k:ad, cells:{dim:ad,gasto:d.gasto,leads:a.leads,cpl:d.cpl}, _ord:(d.cpl!=null?d.cpl:Infinity)};})
    .sort((a,b)=>a._ord-b._ord).slice(0,10);
  renderTable({id:'mTopCac', center:true,
    cols:[{key:'dim',label:'Anúncios',type:'dim',big:true},{key:'gasto',label:'Gasto',type:'brl'},{key:'leads',label:'Conversas',type:'int'},{key:'cpl',label:'CPL',type:'brl'}],
    rows:topRows});

  const dl=daily(fL,fM,fS).slice().reverse();
  const crmNull=c=>{ if(!crmOn){ c.leads=c.cpl=c.prop=c.mqls=c.tx=c.cpmql=c.reunioes=null; } return c; };
  renderTable({id:'tDaily', cols:META_DAILY_COLS, center:true, fit:true,
    rows:dl.map(x=>{const d=derive(x); return {k:x.d, cells:crmNull(dailyCells(x,d))};}),
    total:(()=>{const d=derive(t);return crmNull(dailyCells({...t,d:null},d,true));})(),
    selectable:true, selSet:STATE.selDays,
    onSelect:(k,e)=>{ toggleSet(STATE.selDays,k,e&&(e.ctrlKey||e.metaKey)); syncDateInputs(); renderAll(); },
  });

  // hierarquia — cada tabela vem do escopo que exclui a PRÓPRIA dimensão,
  // então todas as linhas irmãs continuam visíveis para multi-seleção (Ctrl).
  // band:'l' (dim+Gasto) fica grudado na borda esquerda; as demais colunas
  // rolam horizontalmente juntas (band do meio) — cabendo tudo, não aparece
  // scroll nenhum e fica idêntico a uma tabela única, cabeçalho incluso.
  const hcols=[
    {key:'dim',label:'',type:'dim',band:'l'},{key:'gasto',label:'Gasto',type:'brl',band:'l',heat:'gasto'},
    {key:'cpm',label:'CPM',type:'brl'},{key:'im',label:'Impressões',type:'int'},{key:'ctr',label:'CTR',type:'pct'},
    {key:'cl',label:'Cliques',type:'int'},{key:'txmsg',label:'Tx MSG',type:'pct'},
    {key:'leads',label:'Conversas',type:'int',heat:'leads'},{key:'cpl',label:'CPL',type:'brl',heat:'cpl',heatInv:true},
    {key:'txagd',label:'Tx AGD',type:'pct'},{key:'consultas',label:'Consultas',type:'int',heat:'leads'},
    {key:'cpconsulta',label:'Custo/Consulta',type:'brl'},{key:'cac',label:'CAC',type:'brl'},
    {key:'fat',label:'Fat',type:'brl'},{key:'roas',label:'ROAS',type:'num'},
  ];
  hcols.forEach((c,i)=>{ if(i>1) c.w=c.key==='cpconsulta'?112:84; });
  /* Consultas agendadas = agendamentos com atribuição Meta gravada pelo n8n (acamp/aadset/aad).
     Sem atribuição não entra (nunca inferir). Data = data do agendamento. */
  const agd=leadsActive().filter(l=>l.q&&l.acamp&&isDRTV({camp:l.acamp}));
  function agScope(ex){ return agd.filter(l=>[['C',STATE.mSelC,'acamp'],['A',STATE.mSelA,'aadset'],['D',STATE.mSelAd,'aad']]
    .every(([dim,set,f])=>ex===dim||!set.size||[...set].some(v=>norm(v)===norm(l[f]||'')))); }
  const agCount=(list,f,k)=>list.filter(l=>norm(l[f]||'')===norm(k)).length;
  /* Vendas só entram se a aba de Compras trouxer a campanha (sem atribuição = fora desta página). */
  const vds=salesActive().filter(isDRTV);
  function vdScope(ex){ return vds.filter(r=>[['C',STATE.mSelC,'camp'],['A',STATE.mSelA,'adset'],['D',STATE.mSelAd,'ad']]
    .every(([dim,set,f])=>ex===dim||!set.size||set.has(r[f]))); }
  // métricas derivadas, iguais nas linhas e no Total Geral (conversas = Meta)
  function hCells(dim,a,conv,consultas){ const d=derive({...a,leads:conv}), g=d.gasto;
    return {dim,gasto:g,cpm:d.cpm,im:a.im,ctr:d.ctr,cl:a.cl,txmsg:a.cl?conv/a.cl:null,leads:conv,cpl:d.cpl,
      txagd:conv?consultas/conv:null,consultas,cpconsulta:consultas&&g?g/consultas:null,cac:d.cac,fat:d.fat,roas:d.roas}; }
  function hierRows(map,search,list,field){ return Object.entries(map)
    .filter(([k,a])=>!isNoAttrib(k)&&(a.sp||a.leads||a.vendas)&&(!search||norm(k).includes(norm(search))))
    .map(([k,a])=>({k, cells:hCells(k,a,a.leads,agCount(list,field,k))})); }
  function totRowOf(tt,list){ return hCells(null,tt,tt.msgs,list.length); }
  const Sc=metaScope('C'), Sa=metaScope('A'), Sd=metaScope('D');
  const aggC=buildAgg(Sc.fL,Sc.fM,vdScope('C'),'camp'), aggA=buildAgg(Sa.fL,Sa.fM,vdScope('A'),'adset'), aggD=buildAgg(Sd.fL,Sd.fM,vdScope('D'),'ad');
  // Tabelas hierárquicas: NÃO usam "fit" — a dimensão (campanha/conjunto/anúncio)
  // tem largura automática p/ caber o nome INTEIRO por padrão, nunca quebra linha,
  // é redimensionável (arrastar borda) e 2 cliques na borda auto-ajusta (Sheets/Looker).
  renderTable({id:'tCamp', center:true, cols:hcols.map((c,i)=>i===0?{...c,label:'Campanha'}:c), rows:hierRows(aggC,STATE.mSearchC,agScope('C'),'acamp'), total:totRowOf(totals(Sc.fL,Sc.fM,vdScope('C')),agScope('C')),
    selectable:true, selSet:STATE.mSelC, onSelect:(k,e)=>selDim('C',k,e&&(e.ctrlKey||e.metaKey))});
  renderTable({id:'tAdset', center:true, cols:hcols.map((c,i)=>i===0?{...c,label:'Conjunto',big:true}:c), rows:hierRows(aggA,STATE.mSearchA,agScope('A'),'aadset'), total:totRowOf(totals(Sa.fL,Sa.fM,vdScope('A')),agScope('A')),
    selectable:true, selSet:STATE.mSelA, onSelect:(k,e)=>selDim('A',k,e&&(e.ctrlKey||e.metaKey))});
  renderTable({id:'tAd', center:true, cols:hcols.map((c,i)=>i===0?{...c,label:'Anúncio'}:c), rows:hierRows(aggD,STATE.mSearchD,agScope('D'),'aad'), total:totRowOf(totals(Sd.fL,Sd.fM,vdScope('D')),agScope('D')),
    selectable:true, selSet:STATE.mSelAd, onSelect:(k,e)=>selDim('D',k,e&&(e.ctrlKey||e.metaKey))});
  updateTblToolsUI();

  // Mar03/Mar10: cada gráfico varia a dimensão da sua tabela — MQLs por dia, 1 linha
  // por membro, com legenda própria (cor · nome completo · CPA) e filtro bidirecional
  // com a tabela (STATE.mSel* determina quais linhas o gráfico plota).
  mqlByDimChart('chCamp', Sc.fL, Sc.fM, Sc.fS, aggC, 'camp', STATE.mSelC);
  mqlByDimChart('chAdset', Sa.fL, Sa.fM, Sa.fS, aggA, 'adset', STATE.mSelA);
  mqlByDimChart('chAd', Sd.fL, Sd.fM, Sd.fS, aggD, 'ad', STATE.mSelAd);

}

/* ---------------- PÁGINA: Agendamentos (auditoria) ---------------- */
const escA=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function renderAgenda(){
  const fL=leadsActive().filter(l=>l.q).sort((a,b)=>(a.d<b.d?1:a.d>b.d?-1:0));
  document.getElementById('agCount').textContent=fL.length+' agendamentos · '+fL.filter(l=>l.o).length+' do tráfego pago';
  renderTable({id:'tAgenda', center:true,
    cols:[{key:'agd',label:'Agendado em',type:'date'},{key:'nm',label:'Nome',type:'dim',big:true},
      {key:'ph',label:'Telefone',type:'dim',w:110},
      {key:'org',label:'Origem',type:'html',w:140},{key:'anu',label:'Campanha · Anúncio (Meta)',type:'dim',w:240},{key:'lk',label:'Abrir conversa',type:'html',w:130}],
    rows:fL.map((l,i)=>({k:'a'+i, cells:{agd:l.agd||l.d,nm:l.nm,ph:l.ph,org:l.o?'<span class="tag-origem tag-pago">Tráfego Pago</span>':'Não identificado',anu:l.acamp?(l.acamp+' · '+(l.aad||'')):'—',
      lk:l.lk?`<a class="crm-link" href="${escA(l.lk)}" target="_blank" rel="noopener noreferrer">Abrir no CRM ↗</a>`:'—'}}))});
}

/* ---------------- date presets ---------------- */
const PRESETS=[
  ['hoje','Hoje',()=>[TODAY,TODAY]],
  ['ontem','Ontem',()=>[addDays(TODAY,-1),addDays(TODAY,-1)]],
  ['3d','3 dias',()=>[addDays(TODAY,-2),TODAY]],
  ['7d','7 dias',()=>[addDays(TODAY,-6),TODAY]],
  ['14d','14 dias',()=>[addDays(TODAY,-13),TODAY]],
  ['30d','30 dias',()=>[addDays(TODAY,-29),TODAY]],
  ['mes','Este mês',()=>{const [y,m]=TODAY.split('-');return [`${y}-${m}-01`,TODAY];}],
  ['mespass','Mês passado',()=>{const dt=new Date(TODAY+'T00:00:00');const f=new Date(dt.getFullYear(),dt.getMonth()-1,1);const l=new Date(dt.getFullYear(),dt.getMonth(),0);return [dstr(f),dstr(l)];}],
  ['todo','Todo período',()=>[B.date_min,B.date_max]],
];
/* rótulo do botão de período — mostra o intervalo aplicado dentro do próprio botão */
function syncDateInputs(){
  const el=document.getElementById('periodBtnLabel'); if(!el) return;
  if(STATE.selDays.size){ el.textContent=STATE.selDays.size+(STATE.selDays.size>1?' dias selecionados':' dia selecionado'); return; }
  const pr=PRESETS.find(p=>p[0]===STATE.preset);
  if(STATE.from&&STATE.to) el.textContent=brdate(STATE.from)+' – '+brdate(STATE.to)+(pr?' · '+pr[1]:'');
  else el.textContent='Selecionar período';
}
function applyPreset(id){ const p=PRESETS.find(x=>x[0]===id); if(!p)return; const [f,t]=p[2]();
  STATE.from=f; STATE.to=t; STATE.preset=id; STATE.selDays.clear(); ppClose(); syncDateInputs(); renderAll(); }

/* ---- popover do seletor de período (estilo Data Studio) ---- */
const MONTHS_PT=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const DOW_PT=['D','S','T','Q','Q','S','S'];
const PP={from:null,to:null,preset:'',fromView:'',toView:''};
function ymView(ds){ return (ds||TODAY).slice(0,7); }
function shiftView(view,delta){ const [y,m]=view.split('-').map(Number); const dt=new Date(y,m-1+delta,1); return dt.getFullYear()+'-'+pad(dt.getMonth()+1); }
function ppIsOpen(){ const pop=document.getElementById('periodPop'); return pop && !pop.hidden; }
function ppOpen(){
  PP.from=STATE.from; PP.to=STATE.to; PP.preset=STATE.selDays.size?'':STATE.preset;
  PP.fromView=ymView(STATE.from); PP.toView=ymView(STATE.to);
  document.getElementById('periodPop').hidden=false;
  document.getElementById('periodBtn').setAttribute('aria-expanded','true');
  ppRenderAll();
}
function ppClose(){ const pop=document.getElementById('periodPop'); if(pop) pop.hidden=true;
  const b=document.getElementById('periodBtn'); if(b) b.setAttribute('aria-expanded','false'); }
function ppRenderAll(){ ppRenderPresets(); ppRenderCal('from'); ppRenderCal('to'); ppRenderRange(); }
function ppRenderPresets(){
  const host=document.getElementById('ppPresets');
  host.innerHTML=PRESETS.map(p=>`<button class="pp-preset ${PP.preset===p[0]?'active':''}" data-p="${p[0]}">${p[1]}</button>`).join('');
  host.querySelectorAll('.pp-preset').forEach(c=>c.addEventListener('click',()=>{
    const p=PRESETS.find(x=>x[0]===c.dataset.p); const [f,t]=p[2]();
    PP.from=f; PP.to=t; PP.preset=p[0]; PP.fromView=ymView(f); PP.toView=ymView(t); ppRenderAll();
  }));
}
function ppRenderCal(side){
  const host=document.getElementById(side==='from'?'ppCalFrom':'ppCalTo');
  const view=side==='from'?PP.fromView:PP.toView;
  const [y,m]=view.split('-').map(Number);
  const startDow=new Date(y,m-1,1).getDay(), dim=new Date(y,m,0).getDate();
  let cells='';
  for(let i=0;i<startDow;i++) cells+='<span class="pp-day empty"></span>';
  for(let d=1;d<=dim;d++){
    const ds=view+'-'+pad(d);
    const inR=PP.from&&PP.to&&ds>=PP.from&&ds<=PP.to, isEdge=(ds===PP.from||ds===PP.to);
    const cls=['pp-day']; if(inR) cls.push('in'); if(ds===PP.from) cls.push('edge-l'); if(ds===PP.to) cls.push('edge-r'); if(isEdge) cls.push('sel');
    cells+=`<button class="${cls.join(' ')}" data-side="${side}" data-d="${ds}">${d}</button>`;
  }
  host.innerHTML=`<div class="pp-cal-head"><span class="pp-cal-title">${side==='from'?'Data de início':'Data de término'}</span></div>
    <div class="pp-cal-nav"><button class="pp-nav" data-nav="-1">‹</button><span class="pp-cal-month">${MONTHS_PT[m-1]} ${y}</span><button class="pp-nav" data-nav="1">›</button></div>
    <div class="pp-dow">${DOW_PT.map(x=>`<span>${x}</span>`).join('')}</div>
    <div class="pp-grid">${cells}</div>`;
  host.querySelectorAll('.pp-nav').forEach(b=>b.addEventListener('click',()=>{
    const nv=shiftView(view,+b.dataset.nav); if(side==='from') PP.fromView=nv; else PP.toView=nv; ppRenderCal(side);
  }));
  host.querySelectorAll('.pp-day[data-d]').forEach(b=>b.addEventListener('click',()=>ppPickDay(side,b.dataset.d)));
}
function ppPickDay(side,ds){
  PP.preset='';
  if(side==='from'){ PP.from=ds; if(PP.to&&PP.from>PP.to) PP.to=PP.from; }
  else { PP.to=ds; if(PP.from&&PP.to<PP.from) PP.from=PP.to; }
  ppRenderAll();
}
function ppRenderRange(){
  const el=document.getElementById('ppRange');
  if(PP.from&&PP.to){ const n=Math.round((new Date(PP.to+'T00:00:00')-new Date(PP.from+'T00:00:00'))/86400000)+1;
    el.textContent=brdate(PP.from)+' – '+brdate(PP.to)+(n>0?' · '+n+(n>1?' dias':' dia'):''); }
  else el.textContent='Selecione as datas';
}
function ppApply(){
  if(!PP.from||!PP.to){ ppClose(); return; }
  STATE.from=PP.from; STATE.to=PP.to; STATE.preset=PP.preset||''; STATE.selDays.clear();
  ppClose(); syncDateInputs(); renderAll();
}

/* ---------------- navigation & boot ---------------- */
function setPage(p){ STATE.page=p;
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.page===p));
  document.getElementById('page-geral').classList.toggle('active',p==='geral');
  document.getElementById('page-meta').classList.toggle('active',p==='meta');
  document.getElementById('page-rel').classList.toggle('active',p==='rel');
  document.getElementById('page-agenda').classList.toggle('active',p==='agenda');
  document.getElementById('ptitle').textContent = {meta:'Meta Ads',rel:'Relatório',agenda:'Agendamentos'}[p]||'Visão Geral';
  document.getElementById('navToggle').checked=false;
  history.replaceState(null,'', '#'+p);
  renderAll();
}
function renderAll(){ if(STATE.page==='meta') renderMeta(); else if(STATE.page==='rel') renderRelatorio(); else if(STATE.page==='agenda') renderAgenda(); else renderGeral(); }

function applyTheme(){ const t=localStorage.getItem('dt_theme'); if(t==='light') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme','dark'); }
applyTheme();
document.getElementById('themeBtn').addEventListener('click',()=>{ const dark=document.documentElement.getAttribute('data-theme')==='dark'; localStorage.setItem('dt_theme',dark?'light':'dark'); applyTheme(); renderAll(); });

document.querySelectorAll('.nav-item').forEach(n=>n.addEventListener('click',()=>setPage(n.dataset.page)));
document.getElementById('taxToggle').addEventListener('click',function(){ STATE.tax=!STATE.tax; this.classList.toggle('on',STATE.tax); renderAll(); });
/* seletor de período: abre/fecha popover, aplicar/cancelar, fechar ao clicar fora/Esc */
document.getElementById('periodBtn').addEventListener('click',e=>{ e.stopPropagation(); ppIsOpen()?ppClose():ppOpen(); });
document.getElementById('ppApply').addEventListener('click',ppApply);
document.getElementById('ppCancel').addEventListener('click',ppClose);
document.getElementById('periodPop').addEventListener('click',e=>e.stopPropagation());
document.addEventListener('click',()=>{ if(ppIsOpen()) ppClose(); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&ppIsOpen()) ppClose(); });
document.getElementById('clearBtn').addEventListener('click',()=>{ STATE.mSelC.clear();STATE.mSelA.clear();STATE.mSelAd.clear();STATE.selDays.clear();
  STATE.mSearchC='';STATE.mSearchA='';STATE.mSearchD=''; applyPreset('mes'); });
document.getElementById('refreshBtn').addEventListener('click',function(){ this.classList.add('loading'); location.href=location.pathname+'?t='+Date.now()+location.hash; });


/* popover da verba mensal */
(function wireBudget(){
  const btn=document.getElementById('budgetBtn'), pop=document.getElementById('budgetPop'), inp=document.getElementById('budgetInput'), info=document.getElementById('budgetInfo');
  if(!btn||!pop) return;
  const parse=()=>{ const s=(inp.value||'').trim().replace(/\./g,'').replace(',','.'); const n=parseFloat(s); return isFinite(n)&&n>0?n:null; };
  const refreshInfo=()=>{ const keep=BUDGET; BUDGET=parse(); const p=paceInfo(); BUDGET=keep;
    info.innerHTML=p?`Realizado no mês: <b>${brl(p.gasto)}</b> (${pct(p.pctUsado)} da verba)<br>Restante: <b>${brl(Math.max(0,p.restante))}</b> em <b>${p.restDias}</b> dia${p.restDias>1?'s':''}<br>Pace ideal: <b>${p.restante>0?brl(p.pace)+'/dia':'verba esgotada'}</b> · plano linear ${brl(p.plano)}/dia`:'Informe a verba para ver o pace.'; };
  const open=()=>{ inp.value=BUDGET==null?'':nf2.format(BUDGET); refreshInfo(); pop.hidden=false; setTimeout(()=>inp.focus(),0); };
  const close=()=>{ pop.hidden=true; };
  btn.addEventListener('click',e=>{ e.stopPropagation(); pop.hidden?open():close(); });
  pop.addEventListener('click',e=>e.stopPropagation());
  document.addEventListener('click',close);
  inp.addEventListener('input',refreshInfo);
  inp.addEventListener('keydown',e=>{ if(e.key==='Enter') document.getElementById('budgetSave').click(); if(e.key==='Escape') close(); });
  document.getElementById('budgetCancel').addEventListener('click',close);
  document.getElementById('budgetClear').addEventListener('click',()=>{ try{localStorage.removeItem('dt_budget');}catch(e){} BUDGET=loadBudget(); renderBudgetBtn(); close(); renderAll(); });
  document.getElementById('budgetSave').addEventListener('click',()=>{ BUDGET=parse(); try{ BUDGET==null?localStorage.removeItem('dt_budget'):localStorage.setItem('dt_budget',String(BUDGET)); }catch(e){} renderBudgetBtn(); close(); renderAll(); });
  renderBudgetBtn();
})();

/* painel de Metas & parâmetros — edita ao vivo, salva em localStorage e recolore
   as tabelas de anúncio (sem re-renderizar os gráficos) */
(function wireMetas(){
  const num=el=>{ const s=(el&&el.value||'').trim(); if(s==='') return null; const n=parseFloat(s.replace(',','.')); return isFinite(n)?n:null; };
  const onEdit=()=>{
    METAS.cpmql=num(document.getElementById('metaCpmql'));
    METAS.cac=num(document.getElementById('metaCac'));
    const vm=num(document.getElementById('metaVolMin')); METAS.volMin=(vm!=null&&vm>=1)?Math.round(vm):METAS_DEFAULT.volMin;
    const nd=num(document.getElementById('metaNdias')); METAS.nDias=(nd!=null&&nd>=1)?Math.round(nd):METAS_DEFAULT.nDias;
    saveMetas(); renderMetasNote();
    if(STATE.page==='rel') renderRelAds();   // só as tabelas, sem mexer nos gráficos
  };
  ['metaCpmql','metaCac','metaVolMin','metaNdias'].forEach(id=>{ const el=document.getElementById(id); if(el) el.addEventListener('input',onEdit); });
  const rb=document.getElementById('relMetasReset');
  if(rb) rb.addEventListener('click',()=>{ METAS.cpmql=METAS_DEFAULT.cpmql; METAS.cac=METAS_DEFAULT.cac; METAS.volMin=METAS_DEFAULT.volMin; METAS.nDias=METAS_DEFAULT.nDias;
    try{ localStorage.removeItem('dt_metas'); }catch(e){} syncMetasInputs(); if(STATE.page==='rel') renderRelAds(); });
  syncMetasInputs();
})();

/* busca + limpar filtro das 3 tabelas hierárquicas (Campanha/Conjunto/Anúncio) */
(function wireMetaTableTools(){
  const debTimers={};
  TBL_TOOLS.forEach(sp=>{
    const inp=document.getElementById(sp.inId), btn=document.getElementById(sp.btnId);
    if(inp) inp.addEventListener('input',()=>{
      STATE[sp.sKey]=inp.value;
      clearTimeout(debTimers[sp.sKey]);
      debTimers[sp.sKey]=setTimeout(()=>{ if(STATE.page==='meta') renderMeta(); },150);
    });
    if(btn) btn.addEventListener('click',()=>{
      STATE[sp.sKey]=''; STATE[sp.selKey].clear();
      if(inp) inp.value='';
      if(STATE.page==='meta') renderMeta();
    });
  });
})();

/* toggle de métrica (CPA/CPL/CAC) dos gráficos "por dia" abaixo das 3 tabelas
   hierárquicas — cada painel (.pc-metrics) guarda a dimensão em data-chart e cada
   botão a métrica em data-metric; clique troca STATE.chMetric[dim] e re-renderiza. */
(function wireChartMetricToggle(){
  document.querySelectorAll('.pc-metrics').forEach(box=>{
    const dim=box.dataset.chart;
    box.querySelectorAll('.pc-metric-btn').forEach(btn=>{
      btn.addEventListener('click',()=>{
        if(STATE.chMetric[dim]===btn.dataset.metric) return;
        STATE.chMetric[dim]=btn.dataset.metric;
        box.querySelectorAll('.pc-metric-btn').forEach(b=>b.classList.toggle('active', b===btn));
        if(STATE.page==='meta') renderMeta();
      });
    });
  });
})();

document.getElementById('updated').innerHTML='Última atualização:<br>'+B.generated_at_brt+' (BRT)';
document.getElementById('buildFoot').textContent='build __BUILD_ID__';
document.getElementById('buildFoot2').textContent='· build __BUILD_ID__';

syncDateInputs();
setPage(['#meta','#rel','#agenda'].includes(location.hash)?location.hash.slice(1):'geral');

/* auto-refresh com cache-bust ~30 min */
setTimeout(()=>{ location.href=location.pathname+'?t='+Date.now()+location.hash; }, 30*60*1000);
