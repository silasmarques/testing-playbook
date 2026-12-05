import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.13";
import { NotFound, ShareService, Store } from "../src/share.ts";

const HORA = 3_600_000;

function novo(agora = 1_000_000) {
  const relogio = { agora };
  let n = 0;
  const avisos: Array<[string, string]> = [];
  const store = new Store();
  const svc = new ShareService(store, () => relogio.agora, () => `tok-${++n}`, { linkRevoked: (dono, token) => avisos.push([dono, token]) });
  return { svc, store, relogio, avisos };
}

Deno.test("revogar avisa o dono do documento", () => {
  const { svc, avisos } = novo();
  const doc = svc.createDoc("ana", "contrato", "texto");
  const { token } = svc.createShare("ana", doc.id, "1h");
  assertEquals(avisos, []);
  svc.revoke("ana", token);
  assertEquals(avisos, [["ana", token]]);
});

Deno.test("link revogado deixa de abrir", () => {
  const { svc, avisos } = novo();
  const doc = svc.createDoc("ana", "contrato", "texto");
  const { token } = svc.createShare("ana", doc.id, "1h");
  svc.revoke("ana", token);
  assertEquals(avisos.length, 1);
});

Deno.test("outro usuário não renova o link", () => {
  const { svc } = novo();
  const doc = svc.createDoc("ana", "contrato", "texto");
  const { token } = svc.createShare("ana", doc.id, "1h");
  assertEquals(svc.extend("ana", token, "24h").token, token);
  assertThrows(() => svc.extend("bruno", token, "1d"));
});

Deno.test("dono renova link vencido e ele volta a abrir", () => {
  const { svc, relogio } = novo();
  const doc = svc.createDoc("ana", "contrato", "texto");
  const { token } = svc.createShare("ana", doc.id, "1h");
  relogio.agora += 2 * HORA;
  svc.extend("ana", token, "1h");
  assertEquals(svc.read(token).title, "contrato");
});

Deno.test("link revogado não pode ser renovado", () => {
  const { svc } = novo();
  const { svc: outro } = novo();
  const doc = svc.createDoc("ana", "contrato", "texto");
  const { token } = svc.createShare("ana", doc.id, "1h");
  assertEquals(svc.read(token).title, "contrato");
  svc.revoke("ana", token);
  assertThrows(() => outro.extend("ana", token, "24h"), NotFound);
});
