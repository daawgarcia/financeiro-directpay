"use client";

import { useState } from "react";

/** Escolha da operadora do cartao ao gerar o link, com o campo do link quando ela esta em modo manual. */
export function OperadoraCampos({ padrao, manual }: { padrao: "REDE" | "SAUDE_SERVICE"; manual: { REDE: boolean; SAUDE_SERVICE: boolean } }) {
  const [op, setOp] = useState(padrao);
  return (
    <>
      <label className="dp-label">Operadora
        <select className="ea-field" name="operadora" value={op} onChange={(e) => setOp(e.target.value as "REDE" | "SAUDE_SERVICE")}>
          <option value="REDE">Rede (ate 12x)</option>
          <option value="SAUDE_SERVICE">Saude Service (ate 21x)</option>
        </select>
      </label>
      {manual[op] ? (
        <label className="dp-label" style={{ flex: 1, minWidth: 260 }}>
          Link criado no portal da {op === "REDE" ? "Rede" : "Saude Service"}
          <input className="ea-field" name="linkManual" type="url" placeholder="https://..." required />
        </label>
      ) : null}
    </>
  );
}
