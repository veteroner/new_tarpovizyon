import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {validateAricilikSnapshot, ARICILIK_YILI} from '../aricilikResmi';
import {IlAricilikPage} from '../../tarpovizyon-basic/templates/IlAricilikPage';
import {BeekeepingKpiCards} from '../../pages/beekeeping/BeekeepingKpiCards';

let mode: 'ready'|'loading'|'error' = 'ready';
const snapshot=validateAricilikSnapshot(JSON.parse(readFileSync(new URL('./fixtures/aricilik2025.json', import.meta.url),'utf8')));
vi.mock('@tanstack/react-query',()=>({useQuery:()=>mode==='ready' ? {data:snapshot} : {isLoading:mode==='loading',isError:mode==='error'}}));
vi.mock('../../tarpovizyon-basic/charts/TurkeyProvinceMap',()=>({TurkeyProvinceMap:({values}:{values:Record<string,number>})=><div>MAP:{Object.keys(values).length}:{values.Ordu}</div>}));
vi.mock('../../tarpovizyon-basic/charts/RankingBlock',()=>({RankingBlock:({items}:{items:{name:string;value:number}[]})=><div>RANK:{items.length}:{[...items].sort((a,b)=>b.value-a.value)[0].name}</div>}));
vi.mock('../../tarpovizyon-basic/charts/RankedTable',()=>({RankedTable:({items}:{items:unknown[]})=><div>TABLE:{items.length}</div>}));
vi.mock('../../components/ui/Card',()=>({StatCard:({label,value,sub}:{label:string;value:string;sub:string})=><div>{label}:{value}:{sub}</div>}));
describe('2025 aricilik displayed annual data',()=>{
 it('Basic exact official KPIs and province-only graphics',()=>{
   mode='ready';
   let html=renderToStaticMarkup(<IlAricilikPage config={{title:'Arıcılık'}}/>);
   expect(html).toContain('97.253');expect(html).toContain('8.817.155');expect(html).toContain('96.646');expect(html).toContain('3.258');
   expect(html).toContain('MAP:81:16750');expect(html).toContain('RANK:81:Ordu');expect(html).toContain('TABLE:81');
   expect(html).not.toContain('213.995');expect(html).not.toContain('97.255');expect(html).toContain(ARICILIK_YILI);
 });
 it('Basic missing data shows error and no numeric KPIs',()=>{
   mode='error';let html=renderToStaticMarkup(<IlAricilikPage config={{title:'Arıcılık'}}/>);
   expect(html).toContain('doğrulanamadı');expect(html).not.toContain('97.253');expect(html).not.toContain('MAP:');
 });
 it('Basic loading not zero',()=>{
   mode='loading';let html=renderToStaticMarkup(<IlAricilikPage config={{title:'Arıcılık'}}/>);
   expect(html).toContain('yükleniyor');expect(html).not.toContain('Kovan Varlığı');
 });
 it('Pro KPI card distinguishes enterprise and year',()=>{
   const n=snapshot.national;const html=renderToStaticMarkup(<BeekeepingKpiCards kpiMetrics={{totalBeekeepers:n.isletme_sayisi,beekeeperGrowth:null,totalHives:n.toplam_kovan,totalHoneyProduction:n.bal_uretimi_ton,totalBeeswaxProduction:n.balmumu_uretimi_ton,avgYield:n.bal_verimi_kg,kovanYili:'2025',balYili:'2025'}}/>);
   expect(html).toContain('Arıcılık işletmesi sayısı');expect(html).toContain('97.253');expect(html).toContain('3.258');expect(html).toContain('2025');
 });
});
