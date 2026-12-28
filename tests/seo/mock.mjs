import { serveCatalog } from '../sitemap/origin.mjs';
import http from 'node:http';
const rows = ['a','b'].map((token,i)=>({
  token,magnitud:4,laltitud:'16.4',longitud:'-99.7',
  detalles:'10 km al SUR de Simulado, GRO',fecha:'2026-12-26T05:5'+i+':00Z',
}));
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if (serveCatalog(req, res, u)) return;
  let data=null;
  if(u.pathname.endsWith('/latest'))data=rows;
  if(u.pathname.endsWith('/detail'))data=rows.find(q=>q.token===u.searchParams.get('id'))??null;
  if(u.pathname.endsWith('/statistics')) {
    const start = u.searchParams.get('startDate');
    const end = u.searchParams.get('endDate');
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',
    }).format(new Date());
    const expected = new Date(today+'T12:00:00Z');
    expected.setUTCDate(expected.getUTCDate()-30);
    if(end===today && start===expected.toISOString().slice(0,10)) data={totalCount:2};
    else res.statusCode=400;
  }
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({data,pagination:{current:1,total:1}}));
}).listen(46223,'127.0.0.1');
