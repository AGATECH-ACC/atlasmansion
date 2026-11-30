// Export an already-authorized finance_report JSON response, without credentials.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(path,aliases={}){const module={exports:{}};const source=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;vm.runInThisContext(`(function(module,exports,require){${source}\n})`)(module,module.exports,name=>aliases[name]??require(name));return module.exports;}
const [input,start,end,company='combined']=process.argv.slice(2);
if(!input||!start||!end)throw new Error('Usage: node scripts/export-finance-report.mjs data.json YYYY-MM-DD YYYY-MM-DD [combined|bakery|cafe]');
const finance=load('lib/onesystem/finance-report.ts');
const {createFinancePdf,createFinanceWorkbook,reportFilename}=load('lib/onesystem/finance-report-export.ts',{'@/lib/onesystem/finance-report':finance});
const report=finance.buildFinanceReport(JSON.parse(readFileSync(input,'utf8')),company,start,end);
const [pdf,xlsx]=await Promise.all([createFinancePdf(report,new Uint8Array(readFileSync('public/fonts/NotoSansSC-Invoice.ttf'))),createFinanceWorkbook(report)]);
mkdirSync('output/finance',{recursive:true});
const base=`output/finance/${reportFilename(report)}`;
writeFileSync(`${base}.pdf`,new Uint8Array(await pdf.arrayBuffer()));writeFileSync(`${base}.xlsx`,new Uint8Array(await xlsx.arrayBuffer()));
console.log(JSON.stringify({pdf:`${base}.pdf`,excel:`${base}.xlsx`,revenue:report.revenue,costOfSales:report.cogs,operatingExpenses:report.opex,netProfit:report.netProfit,issues:report.issues.length}));
