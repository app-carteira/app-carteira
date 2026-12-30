const C=require('../core.js'),eq=(n,a,b)=>{const x=JSON.stringify(a),y=JSON.stringify(b);if(x!==y){console.log('FALHOU',n,x,'≠',y);process.exitCode=1}else console.log('ok',n)};
eq('valor',['1.234,56','45,90+12','1234.56','1.500','R$ 10','-3,2','abc','1,234.56'].map(C.centavos),[123456,5790,123456,150000,1000,-320,null,123456]);
eq('meses',[C.somaMeses('2027-01-31',1),C.somaMeses('2027-01-31',12),C.somaMeses('2027-02-28',1,31),C.mesMais('2027-01',-1)],['2027-02-28','2028-01-31','2027-03-31','2026-12']);
eq('parcelas',C.parcelas(10000,3,'2027-01-31').map(p=>[p.data,p.valor,p.parc]),[['2027-01-31',3334,'1/3'],['2027-02-28',3333,'2/3'],['2027-03-31',3333,'3/3']]);
const S={contas:[{id:'cc',nome:'CC',tipo:'corrente',inicial:100000,desde:'2027-01-01'},{id:'ct',nome:'Visa',tipo:'cartao',inicial:0,fecha:3,vence:10,desde:'2027-01-01'}],
categorias:[{id:'a',nome:'Alimentação',tipo:'d'},{id:'am',nome:'Mercado',pai:'a',tipo:'d'},{id:'s',nome:'Salário',tipo:'r'}],
lancamentos:[{id:'1',data:'2027-01-05',tipo:'r',conta:'cc',valor:500000,cat:'s',fav:'Empresa'},{id:'2',data:'2027-01-06',tipo:'d',conta:'ct',valor:30000,cat:'am',fav:'Mercado X'},{id:'3',data:'2027-01-10',tipo:'r',conta:'ct',valor:5000,cat:'am',fav:'Mercado X'},{id:'4',data:'2027-02-10',tipo:'t',conta:'cc',para:'ct',valor:25000},{id:'5',data:'2027-02-03',tipo:'d',conta:'ct',valor:7000,partes:[{cat:'a',valor:2000},{cat:'am',valor:5000}]},{id:'6',data:'2027-02-04',tipo:'d',conta:'cc',valor:1,cat:'a',cancelado:true}],
agendados:[{id:'x',tipo:'d',conta:'cc',fav:'Aluguel',valor:100000,freq:'mensal',prox:'2027-01-31',dia:31},{id:'y',tipo:'d',conta:'ct',fav:'Streaming',valor:4000,freq:'mensal',prox:'2027-02-05',dia:5}],orcamentos:[{id:'i1',t:'item',cat:'a',hist:[{de:'2027-01',v:120000,per:'anual'}]},{id:'i2',t:'item',cat:'am',hist:[{de:'2027-01',v:20000,per:'mensal'},{de:'2027-03',v:30000,per:'mensal'}]},{id:'i3',t:'item',cat:'s',hist:[{de:'2027-01',v:480000,per:'mensal'}]}]};
eq('saldos',C.saldos(S),{cc:575000,ct:-7000});eq('saldo jan',C.saldos(S,'2027-01-31'),{cc:600000,ct:-25000});
eq('extrato',C.extrato(S,'ct').map(x=>x.saldo),[-30000,-25000,-32000,-7000]);
eq('totais: estorno abate, transferência fora',C.totais(S,'2027-01-01','2027-01-31'),{r:500000,d:25000,saldo:475000});
const o=C.orcamento(S,'2027-01');eq('orçamento',[o.d[0].orc,o.d[0].real,o.tr],[30000,25000,{orc:480000,real:500000}]);
eq('faturas',C.faturas(S,'ct','2027-02-12').map(f=>[f.fecha,f.vence,f.total,f.aberto,f.situacao]),[['2027-02-03','2027-02-10',25000,0,'paga'],['2027-03-03','2027-03-10',7000,7000,'aberta']]);
eq('fatura vence no mês seguinte',C.venceDe({fecha:28,vence:5},'2027-12-28'),'2028-01-05');
eq('ocorrências dia 31',C.ocorrencias(S.agendados[0],'2027-04-30'),['2027-01-31','2027-02-28','2027-03-31','2027-04-30']);
const p=C.previsao(S,'2027-02-01',60);eq('previsão',p.ev.map(e=>[e.data,e.nome,e.v]),[['2027-02-01','Aluguel',-100000],['2027-02-10','Transferência',-25000],['2027-02-28','Aluguel',-100000],['2027-03-10','Fatura Visa',-11000],['2027-03-31','Aluguel',-100000]]);
eq('previsão fecha',p.ini+p.ev.reduce((s,e)=>s+e.v,0),p.fim);
eq('média',C.media(S,'2027-02',1),{s:500000,am:25000});eq('patrimônio',C.patrimonio(S,'2027-01-31'),{tem:600000,deve:25000,total:575000});
const ofx=`OFXHEADER:100\n<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270107120000[-3:BRT]<TRNAMT>-52.30<FITID>A1<MEMO>PADARIA &amp; CIA</STMTTRN><STMTTRN><DTPOSTED>20270106<TRNAMT>5000,00<FITID>A2<NAME>EMPRESA</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>5947.70<DTASOF>20270131</LEDGERBAL></OFX>`;
const lo=C.ler('x.ofx',ofx);eq('ofx',lo.itens.map(i=>[i.data,i.v,i.fav]),[['2027-01-07',-5230,'PADARIA & CIA'],['2027-01-06',500000,'EMPRESA']]);eq('ofx saldo',lo.saldo,594770);eq('confronto',C.confronta(S,'cc',lo.itens).map(x=>x.sit),['novo','casa']);
const q=C.ler('x.qif',"!Type:Bank\nD25/12'2005\nT-1,234.50\nPLoja\nLAlimentação:Mercado\nCX\n^\nD26/12'2005\nT-100.00\nL[Poupança]\n^\nD27/12'2005\nT-30.00\nPMisto\nSAlimentação\n$-10.00\nSLazer\n$-20.00\n^\n");eq('qif',q.itens.map(i=>[i.data,i.v,i.catNome,i.trans,i.st,i.sp?.length]),[['2005-12-25',-123450,'Alimentação:Mercado',null,'R',null],['2005-12-26',-10000,null,'Poupança','',null],['2005-12-27',-3000,null,null,'',2]]);
eq('qif reconhece categoria',C.confronta(S,'cc',q.itens)[0].cat,'am');
eq('csv',C.ler('n.csv','date,title,amount\n2027-01-03,"Posto, Shell",120.50\n').itens.map(i=>[i.data,i.v,i.fav]),[['2027-01-03',12050,'Posto, Shell']]);
eq('csv br',C.ler('n.csv','Extrato\nData;Histórico;Valor\n03/01/2027;Pix;-1.200,00\n').itens.map(i=>[i.data,i.v]),[['2027-01-03',-120000]]);

eq('contas no valor',['10*3+5','100/3','10,50*2=','2.000,00-500'].map(C.centavos),[3500,3333,2100,150000]);
const O=JSON.parse(JSON.stringify(S));O.contas.push({id:'pp',tipo:'poupanca',inicial:0},{id:'em',tipo:'emprestimo',inicial:-900000},{id:'iv',tipo:'investimento',inicial:0});
O.lancamentos.push({id:'t1',data:'2027-01-20',tipo:'t',conta:'cc',para:'pp',valor:30000},{id:'t2',data:'2027-01-21',tipo:'t',conta:'cc',para:'em',valor:50000},{id:'t3',data:'2027-01-22',tipo:'t',conta:'pp',para:'iv',valor:10000});
O.orcamentos.push({id:'d',t:'item',cat:'e:div',hist:[{de:'2027-01',v:50000,per:'mensal'}]},{id:'m',t:'meta',nome:'Viagem',conta:'pp',valor:120000,de:'2027-01',ate:'2027-04'},{id:'r1',t:'aj',mes:'2027-01',de:'am',para:'a',v:5000},{id:'r2',t:'aj',mes:'2027-01',mesDe:'2027-02',de:'am',para:'am',v:2000},{id:'u',t:'aj',mes:'2027-02',para:'a',v:7000,nome:'único'});
eq('plano por mês, com histórico, remanejamento e item único',['2026-12','2027-01','2027-02','2027-03'].map(m=>[C.orcMes(O,m).a||0,C.orcMes(O,m).am||0]),[[0,0],[15000,17000],[17000,18000],[10000,30000]]);
const oj=C.orcamento(O,'2027-01');eq('especiais e metas',[oj.esp.map(x=>[x.id,x.real,x.orc]),oj.metas.map(x=>[x.real,x.orc])],[[['e:div',50000,50000],['e:pou',10000,0]],[[20000,30000]]]);
eq('total de saídas',oj.ts,{orc:32000+50000+30000,real:25000+50000+10000+20000});
eq('ano = soma dos meses',C.orcamento(O,['2027-01','2027-02','2027-03']).d[0].orc,32000+35000+40000);
eq('período semanal e por mês',[C.porMes({v:10000,per:'semanal'},'2027-01'),C.porMes({per:'meses',meses:[1,2,3]},'2027-03')],[43333,3]);
eq('mudar a partir de um mês mantém o passado',C.mudaItem(O.orcamentos[1],'am','2027-02',{v:1,per:'mensal'}).hist.map(h=>[h.de,h.v]),[['2027-01',20000],['2027-02',1]]);
