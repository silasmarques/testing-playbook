// O verificador de links externos precisa conseguir reprovar — sem depender de rede.

import { assertEquals } from "jsr:@std/assert@1.0.13";
import { checkLinks, externalUrls } from "./verify-links.ts";

const DOC = new Map([
  ["playbooks/x.md", "---\nlast-review: 2026-01-01\nsources:\n  - https://fonte.example/a\n---\n\n# X\n\nVeja [a fonte](https://fonte.example/a) e [outra](https://outra.example/b#secao).\n\n```bash\ngit clone https://exemplo-em-codigo.example/repo.git\n```\n"],
  ["README.md", "Texto legal completo: https://licenca.example/texto.\n\n[a mesma](https://fonte.example/a)\n"],
]);

Deno.test("coleta URL de link, de sources e solta no texto; ignora bloco de código", () => {
  assertEquals([...externalUrls(DOC).keys()].sort(), ["https://fonte.example/a", "https://licenca.example/texto", "https://outra.example/b#secao"]);
  assertEquals(externalUrls(DOC).get("https://fonte.example/a"), ["playbooks/x.md", "README.md"]);
});

Deno.test("tudo 200 → nenhum erro", async () => {
  assertEquals(await checkLinks(DOC, () => Promise.resolve(200)), []);
});

Deno.test("404 e falha de rede são acusados, com o arquivo que cita", async () => {
  const errors = await checkLinks(DOC, (url) => {
    if (url.includes("outra")) return Promise.resolve(404);
    if (url.includes("licenca")) return Promise.reject(new Error("dns"));
    return Promise.resolve(200);
  });
  assertEquals(errors, [
    "fonte fora do ar (sem resposta): https://licenca.example/texto — citada em README.md",
    "fonte fora do ar (404): https://outra.example/b#secao — citada em playbooks/x.md",
  ]);
});
