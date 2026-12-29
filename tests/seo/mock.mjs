import http from 'node:http';
const rows = ['a','b'].map((token,i)=>({
  token,magnitud:4,laltitud:'16.4',longitud:'-99.7',
  detalles:'10 km al SUR de Simulado, GRO',fecha:'2026-12-26T05:5'+i+':00Z',
}));
let latestReads=0;
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/__test/latest-reads')return res.end(String(latestReads));
  if(u.pathname==='/api/earthquakes/latest')latestReads++;
  // Reuse exactly the existing SEO observations at the guarded origin boundary.
  if (u.pathname.startsWith('/api/sismos/info/')) {
    if (req.headers['x-apikey'] !== 'fixture-only') return res.writeHead(403).end();
    res.setHeader('Content-Type','application/json');
    if (u.pathname.startsWith('/api/sismos/info/latest/')) {
      return res.end(JSON.stringify({earthquakes:rows,pagination:{page:1,totalPages:1,hasNext:false}}));
    }
    if (u.pathname.startsWith('/api/sismos/info/detail/')) {
      return res.end(JSON.stringify(rows.find(q=>q.token===u.pathname.split('/').pop())??null));
    }
  }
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
