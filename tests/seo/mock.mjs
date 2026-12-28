import http from 'node:http';
const rows = ['a','b'].map((token,i)=>({
  token,magnitud:4,laltitud:'16.4',longitud:'-99.7',
  detalles:'10 km al SUR de Simulado, GRO',fecha:'2026-12-26T05:5'+i+':00Z',
}));
http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  let data=null;
  if(u.pathname.endsWith('/latest'))data=rows;
  if(u.pathname.endsWith('/detail'))data=rows.find(q=>q.token===u.searchParams.get('id'))??null;
  if(u.pathname.endsWith('/statistics'))data={totalCount:2};
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({data,pagination:{current:1,total:1}}));
}).listen(46223,'127.0.0.1');
