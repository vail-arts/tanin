// Source inventory for QA. JSX wiring cannot establish runtime behaviour.
import ts from "typescript";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const rows = [];
for (const root of ["app","features"]) {
  for(const entry of readdirSync(root,{recursive:true}).sort()) {
    if (!entry.endsWith(".tsx")) continue;
    const file = root+"/"+entry;
    const source = ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    function visit(node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag=node.tagName.getText(source);
        const attrs=new Map(node.attributes.properties.map(prop=>ts.isJsxAttribute(prop)
          ? [prop.name.getText(source),prop.initializer?.getText(source)??"true"] : ["spread",prop.getText(source)]));
        const handlers=[...attrs.keys()].filter(k=>/^on[A-Z]/.test(k));
        if (["button","a","Link","input","select","textarea","TextInput","TextArea","Select","summary","form"].includes(tag) || handlers.length || attrs.has("role")) {
          const line=source.getLineAndCharacterOfPosition(node.getStart(source)).line+1;
          const label=["aria-label","title","placeholder","id","href","role"].map(k=>attrs.get(k)).find(Boolean) ??
            (ts.isJsxElement(node.parent) ? node.parent.children.map(c=>c.getText(source)).join("").replace(/<[^>]*>/g,"").trim().slice(0,90) : "");
          const wiring = handlers.join(" ") || (attrs.has("href")?"href":attrs.has("spread")?"props":attrs.get("type")==='"submit"'?"submit":tag==="summary"?"native": "review");
          rows.push([file,line,tag,label,wiring]);
        }
      }
      ts.forEachChild(node,visit);
    }
    visit(source);
  }
}
writeFileSync("docs/controls.tsv",["Source\tLine\tElement\tLabel or expression\tWiring",...rows.map(r=>r.map(v=>String(v).replace(/\s+/g," ")).join("\t"))].join("\n")+"\n");
console.log(rows.length, "JSX sites");
for (const row of rows.filter(r=>r[4]==="review")) console.log(row.join(" "));
