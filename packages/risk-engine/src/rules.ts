import type { DataSource, Evidence, RuleStatus } from "@mercadofake/shared-types";
import {
  BOARD_PARTNERS,
  describeVariants,
  detectBoardPartners,
  detectGpuMentions,
  isGenericBrand,
  normalizeText,
  parseMemorySizeGb,
  parseMemoryType,
  parseTitleMemoryGb,
  sameBrand,
  type GpuModel,
} from "@mercadofake/hardware-database";
import type { AttrMatch, RuleContext } from "./context";
import type { RuleId } from "./config";

export interface RuleOutcome {
  status: RuleStatus;
  riskFactor?: number;
  evidence: Evidence[];
  explanation: string;
  source: DataSource[];
  /** true si la evidencia negativa proviene solo del catálogo compartido. */
  catalogOnly?: boolean;
}

type Rule = (ctx: RuleContext) => RuleOutcome;

const NA = (explanation: string): RuleOutcome => ({ status: "NOT_APPLICABLE", evidence: [], explanation, source: [] });
const UNK = (explanation: string, source: DataSource[] = []): RuleOutcome => ({ status: "UNKNOWN", evidence: [], explanation, source });

const srcOf = (a: AttrMatch): DataSource => (a.attr.source === "catalog" ? "catalog" : a.attr.source === "manual" ? "manual" : "item");
const fromLabel = (a: AttrMatch) => (a.attr.source === "catalog" ? " (dato de la ficha de catálogo compartida)" : "");

/** Precondición común de las reglas técnicas de placas de video. */
function gpuGate(ctx: RuleContext): { model: GpuModel } | RuleOutcome {
  if (ctx.kind === "laptop") return NA("La publicación parece ser una notebook: las especificaciones de placas desktop no aplican.");
  if (ctx.kind === "complete_pc") return NA("La publicación parece ser una computadora completa: no se evalúa como placa de video.");
  if (ctx.kind === "accessory") return NA("La publicación parece ser un accesorio o repuesto, no una placa de video.");
  if (ctx.kind === "unknown") return NA("Categoría no soportada todavía: por ahora el análisis técnico cubre placas de video.");
  if (!ctx.titleModel) return UNK("No se pudo identificar el modelo de GPU en el título.");
  if (!ctx.titleModel.model) return UNK(`El modelo "${ctx.titleModel.matched}" no está en la base de conocimiento.`);
  return { model: ctx.titleModel.model };
}

const isOutcome = (x: unknown): x is RuleOutcome => typeof x === "object" && x !== null && "status" in x;

// ---------------- A. Coherencia ----------------

const COH_MEMORY_SIZE: Rule = (ctx) => {
  const g = gpuGate(ctx);
  if (isOutcome(g)) return g;
  const valid = [...new Set(g.model.variants.map((v) => v.sizeGb))];
  const expected = valid.map((x) => `${x} GB`).join(" o ");
  const evidence: Evidence[] = [];
  let worst: RuleStatus = "PASS";
  let catalogOnly = true;
  let checked = false;

  const attr = ctx.attr.memorySize;
  if (attr) {
    const gb = parseMemorySizeGb(attr.value);
    if (gb != null) {
      checked = true;
      const ok = valid.includes(gb);
      evidence.push({ label: "Memoria (atributo)" + fromLabel(attr), published: attr.value, expected, source: srcOf(attr), mismatch: !ok });
      if (!ok) {
        worst = "FAIL";
        if (attr.attr.source !== "catalog") catalogOnly = false;
      }
    }
  }
  const titleGb = parseTitleMemoryGb(ctx.bundle.listing.title);
  if (titleGb != null) {
    checked = true;
    evidence.push({ label: "Memoria (título)", published: `${titleGb} GB`, expected, source: "item", mismatch: !valid.includes(titleGb) });
    if (!valid.includes(titleGb)) {
      worst = "FAIL";
      catalogOnly = false;
    }
  }
  if (!checked) return UNK("La publicación no informa la capacidad de memoria.");
  if (worst === "PASS") {
    return { status: "PASS", evidence, explanation: `La memoria publicada coincide con las variantes oficiales de ${g.model.name}.`, source: ["item"] };
  }
  if (catalogOnly) {
    return {
      status: "WARNING",
      evidence,
      catalogOnly: true,
      explanation: `La ficha de catálogo indica una memoria incompatible con ${g.model.name} (válido: ${expected}). Puede ser un error del catálogo compartido y no del vendedor.`,
      source: ["catalog"],
    };
  }
  return {
    status: "FAIL",
    evidence,
    explanation: `${g.model.name} solo existe con ${expected}. La memoria publicada no corresponde a ese modelo.`,
    source: ["item"],
  };
};

const COH_BRAND: Rule = (ctx) => {
  const g = gpuGate(ctx);
  if (isOutcome(g)) return g;
  const attr = ctx.attr.brand;
  if (!attr) return UNK("La publicación no informa la marca.");
  const titlePartners = detectBoardPartners(ctx.bundle.listing.title).filter((p) => !sameBrand(p, g.model.chipMaker));
  const chip = g.model.chipMaker;
  const evidence: Evidence[] = [
    { label: "Marca (atributo)" + fromLabel(attr), published: attr.value, expected: titlePartners[0] ?? `Una marca ensambladora de ${chip}`, source: srcOf(attr), mismatch: true },
  ];
  const catalog = attr.attr.source === "catalog";
  if (isGenericBrand(attr.value)) {
    if (titlePartners.length > 0) {
      return {
        status: catalog ? "WARNING" : "FAIL",
        catalogOnly: catalog,
        evidence,
        explanation: `El título anuncia una placa ${titlePartners[0]}, pero la marca declarada es "${attr.value}". Una ${g.model.name} original siempre tiene una marca ensambladora identificable.`,
        source: [srcOf(attr)],
      };
    }
    return {
      status: "WARNING",
      evidence,
      explanation: `La marca declarada es "${attr.value}". Las ${g.model.name} legítimas se comercializan bajo una marca ensambladora conocida.`,
      source: [srcOf(attr)],
    };
  }
  if (sameBrand(attr.value, chip) || (chip === "NVIDIA" && /geforce/i.test(attr.value)) || (chip === "AMD" && /radeon/i.test(attr.value))) {
    evidence[0]!.mismatch = false;
    return { status: "PASS", evidence, explanation: `La marca declarada (${attr.value}) corresponde al fabricante del chip.`, source: [srcOf(attr)] };
  }
  const known = BOARD_PARTNERS[chip].some((p) => sameBrand(p, attr.value));
  if (titlePartners.length > 0 && !titlePartners.some((p) => sameBrand(p, attr.value))) {
    return {
      status: catalog ? "WARNING" : "FAIL",
      catalogOnly: catalog,
      evidence,
      explanation: `El título menciona ${titlePartners.join(", ")} pero la marca declarada es ${attr.value}.`,
      source: [srcOf(attr), "item"],
    };
  }
  if (!known) {
    return {
      status: "WARNING",
      evidence,
      explanation: `${attr.value} no figura entre las marcas ensambladoras registradas para ${chip}. Puede ser una marca legítima no registrada en la base: verificalo.`,
      source: [srcOf(attr)],
    };
  }
  evidence[0]!.mismatch = false;
  return { status: "PASS", evidence, explanation: `La marca ${attr.value} es coherente con el título.`, source: [srcOf(attr), "item"] };
};

const COH_MODEL: Rule = (ctx) => {
  if (ctx.kind === "laptop" || ctx.kind === "complete_pc" || ctx.kind === "accessory" || ctx.kind === "unknown") {
    const g = gpuGate(ctx);
    return isOutcome(g) ? g : NA("");
  }
  const tm = ctx.titleModel;
  if (!tm) return UNK("No se pudo identificar el modelo de GPU en el título.");
  if (!tm.model && tm.legacy) return UNK(`"${tm.matched.toUpperCase()}" es un modelo anterior a la cobertura de la base de conocimiento.`);
  if (!tm.model) {
    return {
      status: "FAIL",
      evidence: [{ label: "Modelo (título)", published: tm.matched.toUpperCase(), expected: "Un modelo desktop existente", source: "item", mismatch: true }],
      explanation: `"${tm.matched.toUpperCase()}" no corresponde a ninguna placa de video desktop registrada en la base oficial (${tm.chipMaker}).`,
      source: ["item"],
    };
  }
  const evidence: Evidence[] = [{ label: "Modelo (título)", published: tm.model.name, expected: tm.model.name, source: "item" }];
  for (const attr of ctx.allAttr.model) {
    const attrMentions = detectGpuMentions(attr.value);
    const am = attrMentions[0];
    if (!am) continue;
    const differs = am.number !== tm.number || am.chipMaker !== tm.chipMaker || (am.suffix ?? null) !== (tm.suffix ?? null);
    evidence.push({ label: "Modelo (atributo)" + fromLabel(attr), published: attr.value, expected: tm.model.name, source: srcOf(attr), mismatch: differs });
    if (am.number !== tm.number || am.chipMaker !== tm.chipMaker || (am.suffix ?? null) !== (tm.suffix ?? null)) {
      const catalog = attr.attr.source === "catalog";
      return {
        status: catalog ? "WARNING" : "FAIL",
        catalogOnly: catalog,
        evidence,
        explanation: `El título anuncia ${tm.model.name} pero el atributo de modelo indica "${attr.value}".`,
        source: [srcOf(attr), "item"],
      };
    }
  }
  return { status: "PASS", evidence, explanation: `${tm.model.name} es un modelo existente y no hay atributos que lo contradigan.`, source: ["item"] };
};

const COH_TECH_OTHER: Rule = (ctx) => {
  const g = gpuGate(ctx);
  if (isOutcome(g)) return g;
  const evidence: Evidence[] = [];
  let fails = 0;
  let catalogFails = 0;
  const problems: string[] = [];
  const validTypes = [...new Set(g.model.variants.map((v) => v.type))];

  const mt = ctx.attr.memoryType;
  if (mt) {
    const t = parseMemoryType(mt.value);
    if (t) {
      const ok = validTypes.includes(t as never);
      evidence.push({ label: "Tipo de memoria" + fromLabel(mt), published: mt.value, expected: validTypes.join(" o "), source: srcOf(mt), mismatch: !ok });
      if (!ok) {
        mt.attr.source === "catalog" ? catalogFails++ : fails++;
        problems.push(
          /^DDR/.test(t)
            ? `${t} es memoria de sistema (RAM), no memoria de video de una ${g.model.name}, que usa ${validTypes.join(" o ")}`
            : `el tipo de memoria ${t} no corresponde a ${g.model.name} (${validTypes.join(" o ")})`,
        );
      }
    }
  }
  const cm = ctx.attr.chipMaker;
  if (cm) {
    const v = normalizeText(cm.value);
    const expected = g.model.chipMaker;
    const mentionsOther = (["nvidia", "amd", "intel"] as const).some((x) => v.includes(x) && x !== expected.toLowerCase());
    const cmBad = mentionsOther && !v.includes(expected.toLowerCase());
    evidence.push({ label: "Fabricante del chip" + fromLabel(cm), published: cm.value, expected, source: srcOf(cm), mismatch: cmBad });
    if (cmBad) {
      cm.attr.source === "catalog" ? catalogFails++ : fails++;
      problems.push(`el fabricante del chip declarado (${cm.value}) no es ${expected}`);
    }
  }
  const bus = ctx.attr.bus;
  if (bus) {
    const m = normalizeText(bus.value).match(/(\d{2,4})\s*-?\s*bit/);
    if (m) {
      const bits = Number(m[1]);
      const valid = [...new Set(g.model.variants.map((v) => v.busBits))];
      evidence.push({ label: "Bus de memoria" + fromLabel(bus), published: bus.value, expected: valid.map((b) => `${b} bits`).join(" o "), source: srcOf(bus), mismatch: !valid.includes(bits) });
      if (!valid.includes(bits)) {
        bus.attr.source === "catalog" ? catalogFails++ : fails++;
        problems.push(`el bus de ${bits} bits no corresponde a ${g.model.name}`);
      }
    }
  }
  if (evidence.length === 0) return UNK("No hay atributos técnicos adicionales para contrastar (tipo de memoria, bus o fabricante del chip).");
  if (fails > 0) return { status: "FAIL", evidence, explanation: `Inconsistencia técnica: ${problems.join("; ")}.`, source: ["item"] };
  if (catalogFails > 0)
    return { status: "WARNING", catalogOnly: true, evidence, explanation: `La ficha de catálogo presenta inconsistencias: ${problems.join("; ")}.`, source: ["catalog"] };
  return { status: "PASS", evidence, explanation: `Las especificaciones técnicas informadas coinciden con la ficha oficial de ${g.model.name} (${describeVariants(g.model)}).`, source: ["item"] };
};

// ---------------- B. Vendedor ----------------

const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")}%`;

const SEL_REPUTATION: Rule = (ctx) => {
  const s = ctx.bundle.seller;
  if (!s) return UNK("No se pudieron obtener datos del vendedor.");
  const level = s.reputationLevel;
  const ev: Evidence[] = [{ label: "Nivel de reputación", published: level ?? "sin nivel", source: "seller" }];
  if (!level) {
    return UNK(
      (s.transactionsTotal ?? 0) === 0
        ? "El vendedor todavía no tiene reputación calculada. La falta de ventas no se penaliza por sí sola."
        : "Mercado Libre no informa el nivel de reputación del vendedor.",
      ["seller"],
    );
  }
  if (level === "1_red") return { status: "FAIL", evidence: ev, explanation: "El vendedor tiene reputación roja, el nivel más bajo según Mercado Libre.", source: ["seller"] };
  if (level === "2_orange") return { status: "WARNING", evidence: ev, explanation: "El vendedor tiene reputación naranja.", source: ["seller"] };
  return { status: "PASS", evidence: ev, explanation: "La reputación del vendedor es amarilla o verde.", source: ["seller"] };
};

function rateRule(
  ctx: RuleContext,
  rate: number | null | undefined,
  warn: number,
  fail: number,
  label: string,
): RuleOutcome {
  const s = ctx.bundle.seller;
  if (!s) return UNK("No se pudieron obtener datos del vendedor.");
  if (rate == null) return UNK(`Mercado Libre no informa la tasa de ${label}.`, ["seller"]);
  const sales = s.metricsSalesCompleted ?? s.transactionsCompleted;
  if (sales == null || sales < ctx.cfg.seller.minSalesForRates) {
    return UNK(`Volumen de ventas insuficiente (${sales ?? 0}) para que la tasa de ${label} sea representativa.`, ["seller"]);
  }
  const ev: Evidence[] = [
    { label: `Tasa de ${label}`, published: pct(rate), expected: `menor a ${pct(warn)}`, source: "seller", detail: s.metricsPeriod ? `Período: ${s.metricsPeriod}` : undefined },
  ];
  if (rate >= fail) return { status: "FAIL", evidence: ev, explanation: `La tasa de ${label} (${pct(rate)}) es alta.`, source: ["seller"] };
  if (rate >= warn) return { status: "WARNING", evidence: ev, explanation: `La tasa de ${label} (${pct(rate)}) está por encima de lo habitual.`, source: ["seller"] };
  return { status: "PASS", evidence: ev, explanation: `La tasa de ${label} (${pct(rate)}) es baja.`, source: ["seller"] };
}

const SEL_CLAIMS: Rule = (ctx) => rateRule(ctx, ctx.bundle.seller?.claimsRate, ctx.cfg.seller.claimsWarning, ctx.cfg.seller.claimsFail, "reclamos");
const SEL_CANCELLATIONS: Rule = (ctx) =>
  rateRule(ctx, ctx.bundle.seller?.cancellationsRate, ctx.cfg.seller.cancellationsWarning, ctx.cfg.seller.cancellationsFail, "cancelaciones");

export function accountAgeDays(registrationDate: string | null | undefined, now: Date): number | null {
  if (!registrationDate) return null;
  const t = Date.parse(registrationDate);
  if (Number.isNaN(t)) return null;
  return Math.floor((now.getTime() - t) / 86_400_000);
}

const SEL_NEW_ACCOUNT: Rule = (ctx) => {
  const s = ctx.bundle.seller;
  if (!s) return UNK("No se pudieron obtener datos del vendedor.");
  const age = accountAgeDays(s.registrationDate, ctx.now);
  if (age == null) return UNK("No se conoce la antigüedad de la cuenta.", ["seller"]);
  const sales = s.transactionsCompleted ?? s.metricsSalesCompleted;
  const ev: Evidence[] = [
    { label: "Antigüedad de la cuenta", published: `${age} días`, source: "seller" },
    { label: "Operaciones completadas", published: sales == null ? "sin dato" : String(sales), source: "seller" },
  ];
  if (sales == null) return { ...UNK("No se conoce la cantidad de operaciones del vendedor.", ["seller"]), evidence: ev };
  const c = ctx.cfg.seller;
  if (age < c.newAccountDays && sales < c.newAccountMaxSales) {
    return { status: "FAIL", evidence: ev, explanation: `Cuenta creada hace ${age} días con solo ${sales} operaciones.`, source: ["seller"] };
  }
  if (age < c.youngAccountDays && sales < c.youngAccountMaxSales) {
    return { status: "WARNING", evidence: ev, explanation: `Cuenta relativamente nueva (${age} días) con pocas operaciones (${sales}).`, source: ["seller"] };
  }
  return { status: "PASS", evidence: ev, explanation: "La cuenta tiene trayectoria suficiente. La falta de ventas en una cuenta antigua no se penaliza por sí sola.", source: ["seller"] };
};

const SEL_IDENTITY: Rule = (ctx) => {
  const s = ctx.bundle.seller;
  const ids = ctx.bundle.identifiers;
  const listingSeller = ctx.bundle.listing.sellerId;
  if (ids.sellerIdParam && listingSeller && ids.sellerIdParam !== listingSeller) {
    return {
      status: "FAIL",
      evidence: [{ label: "Vendedor", published: listingSeller, expected: ids.sellerIdParam, source: "url", detail: "seller_id del enlace" }],
      explanation: "El vendedor de la publicación no coincide con el vendedor indicado en el enlace.",
      source: ["url", "item"],
    };
  }
  if (!s) return UNK("No se pudieron obtener datos del vendedor.");
  if (!s.siteStatus) return UNK("Mercado Libre no informa el estado de la cuenta.", ["seller"]);
  const ev: Evidence[] = [{ label: "Estado de la cuenta", published: s.siteStatus, expected: "active", source: "seller" }];
  if (s.siteStatus !== "active") return { status: "FAIL", evidence: ev, explanation: `La cuenta del vendedor figura como "${s.siteStatus}".`, source: ["seller"] };
  return { status: "PASS", evidence: ev, explanation: "La cuenta del vendedor está activa.", source: ["seller"] };
};

// ---------------- C. Precio ----------------

const fmtMoney = (n: number, cur: string) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(n);

const PRICE_DEVIATION: Rule = (ctx) => {
  const { stats, reason } = ctx.price;
  if (!stats) return UNK(`Comparación de precios no disponible. ${reason ?? ""}`.trim(), ["price_sample"]);
  const price = ctx.bundle.listing.price!;
  const below = -stats.deviation;
  const ev: Evidence[] = [
    { label: "Precio publicado", published: fmtMoney(price, stats.currency), source: "item" },
    {
      label: "Mediana de ofertas comparables",
      published: fmtMoney(stats.median, stats.currency),
      source: "price_sample",
      detail: `${stats.usedSamples} ofertas (${stats.excludedOutliers} atípicas excluidas). Rango intercuartílico: ${fmtMoney(stats.q1, stats.currency)} – ${fmtMoney(stats.q3, stats.currency)}.`,
    },
  ];
  const tier = ctx.cfg.price.tiers.find((t) => below >= t.minBelow && below < t.maxBelow);
  if (!tier) {
    return {
      status: "PASS",
      riskFactor: 0,
      evidence: ev,
      explanation:
        below > 0
          ? `El precio está ${pct(below)} por debajo de la mediana: dentro de lo esperable.`
          : `El precio está ${pct(-below)} por encima de la mediana.`,
      source: ["item", "price_sample"],
    };
  }
  const weight = 15;
  return {
    status: tier.points >= 12 ? "FAIL" : "WARNING",
    riskFactor: tier.points / weight,
    evidence: ev,
    explanation: `El precio está ${pct(below)} por debajo de la mediana de ofertas comparables (tramo de ${tier.points} puntos).`,
    source: ["item", "price_sample"],
  };
};

// ---------------- D. Contenido ----------------

function needsDescription(ctx: RuleContext): RuleOutcome | null {
  return ctx.bundle.listing.description ? null : UNK("No se pudo obtener la descripción para revisarla.");
}

const CNT_TITLE_DESC: Rule = (ctx) => {
  const miss = needsDescription(ctx);
  if (miss) return miss;
  const tm = ctx.titleModel;
  if (!tm) return NA("No hay un modelo en el título contra el cual contrastar la descripción.");
  const desc = detectGpuMentions(ctx.bundle.listing.description!);
  if (desc.length === 0) return { status: "PASS", evidence: [], explanation: "La descripción no menciona modelos que contradigan el título.", source: ["description"] };
  const mentionsTitle = desc.some((d) => d.number === tm.number && d.chipMaker === tm.chipMaker);
  if (!mentionsTitle) {
    return {
      status: "FAIL",
      evidence: [{ label: "Modelo en la descripción", published: desc.map((d) => d.matched.toUpperCase()).join(", "), expected: tm.matched.toUpperCase(), source: "description" }],
      explanation: "La descripción habla de un modelo distinto al anunciado en el título.",
      source: ["description", "item"],
    };
  }
  return { status: "PASS", evidence: [], explanation: "La descripción es coherente con el modelo del título.", source: ["description"] };
};

const ACCESSORY_TRAP_RE =
  /\b((solo|unicamente|solamente) (se vende )?(la )?caja|caja vacia|no incluye (la )?(placa|gpu|tarjeta)|sin (la )?placa|imagen ilustrativa|foto ilustrativa|fotos ilustrativas|(solo|unicamente) (el |la )?(cooler|backplate|soporte|disipador|ventilador)|replica|juguete|maqueta|llavero)\b/;

const CNT_ACCESSORY_AS_PRODUCT: Rule = (ctx) => {
  const m = ctx.textBlob.match(ACCESSORY_TRAP_RE);
  if (m && (ctx.titleModel || ctx.kind === "gpu")) {
    return {
      status: "FAIL",
      evidence: [{ label: "Texto detectado", published: `"${m[0]}"`, source: ctx.bundle.listing.description ? "description" : "item" }],
      explanation: "El texto indica que no se vende la placa de video completa aunque el título la anuncie.",
      source: ["item", "description"],
    };
  }
  const miss = needsDescription(ctx);
  if (miss) return miss;
  return { status: "PASS", evidence: [], explanation: "No se detectaron indicios de accesorio vendido como producto principal.", source: ["item", "description"] };
};

const CNT_KEYWORD_STUFFING: Rule = (ctx) => {
  const mentions = ctx.titleMentions;
  const makers = new Set(mentions.map((m) => m.chipMaker));
  const ev: Evidence[] = mentions.length > 1 ? [{ label: "Modelos en el título", published: mentions.map((m) => m.matched.toUpperCase()).join(", "), source: "item" }] : [];
  if (mentions.length >= 3 || makers.size >= 2) {
    return { status: "FAIL", evidence: ev, explanation: "El título menciona varios modelos distintos, una práctica usada para aparecer en más búsquedas.", source: ["item"] };
  }
  if (mentions.length === 2) {
    return { status: "WARNING", evidence: ev, explanation: "El título menciona dos modelos distintos.", source: ["item"] };
  }
  return { status: "PASS", evidence: [], explanation: "El título no presenta acumulación de modelos.", source: ["item"] };
};

const USED_RE = /\b(usad[oa]s?|de segunda mano|reacondicionad[oa]|refurbished|reparad[oa]|para repuesto|no funciona|sin funcionar|no da video|no da imagen|con falla|fallad[oa]|minad[oa]|mineria|open box)\b/;
const NEW_RE = /\b(nuev[oa] (y )?sellad[oa]|sellad[oa] de fabrica|0 ?km|nueva en caja cerrada)\b/;

const CNT_CONDITION: Rule = (ctx) => {
  const cond = ctx.bundle.listing.condition;
  if (!cond || cond === "not_specified") return UNK("La publicación no declara condición.");
  const blob = ctx.textBlob;
  if (cond === "new") {
    const m = blob.match(USED_RE);
    if (m) {
      const hard = /no funciona|sin funcionar|no da video|no da imagen|con falla|fallad|para repuesto/.test(m[0]);
      return {
        status: hard ? "FAIL" : "WARNING",
        evidence: [{ label: "Condición declarada", published: "Nuevo", expected: "Coherente con el texto", source: "item", detail: `Texto: "${m[0]}"` }],
        explanation: `Se declara como nuevo pero el texto menciona "${m[0]}".`,
        source: ["item", "description"],
      };
    }
  } else if (cond === "used") {
    const m = blob.match(NEW_RE);
    if (m) {
      return {
        status: "WARNING",
        evidence: [{ label: "Condición declarada", published: "Usado", source: "item", detail: `Texto: "${m[0]}"` }],
        explanation: `Se declara como usado pero el texto dice "${m[0]}".`,
        source: ["item", "description"],
      };
    }
  }
  const miss = needsDescription(ctx);
  if (miss) return miss;
  return { status: "PASS", evidence: [], explanation: "La condición declarada es coherente con el texto.", source: ["item", "description"] };
};

const OFF_PLATFORM_RE =
  /\b(whats ?app|wsp|wpp|whatsapp|telegram|transferencia bancaria|transferime|transferir|cbu|cvu|alias bancario|alias:|pago por fuera|fuera de (mercado ?libre|la plataforma)|por privado|escribime al|llamame al|contactame al|efectivo en mano|deposito bancario|cripto|usdt|binance)\b/;
/** Teléfonos solo con prefijo internacional o una palabra de contacto cerca (evita confundir EAN o part numbers). */
const PHONE_RE = /(?:\+\s?54|(?:\btel\b|\btel\.|\bcel\b|celular|telefono|teléfono|llamame|llamar al|contacto)\D{0,15})[\s\d()-]{8,}/i;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

const CNT_OFF_PLATFORM: Rule = (ctx) => {
  const blob = ctx.textBlob;
  const desc = ctx.bundle.listing.description ?? "";
  const kw = blob.match(OFF_PLATFORM_RE);
  const email = desc.match(EMAIL_RE);
  const phone = desc.match(PHONE_RE);
  const hits = [kw?.[0], email?.[0], phone && phone[0].replace(/\D/g, "").length >= 8 ? "número de teléfono" : null].filter(Boolean) as string[];
  if (hits.length > 0) {
    return {
      status: "FAIL",
      evidence: [{ label: "Indicios de contacto o pago externo", published: hits.join(", "), source: "description" }],
      explanation:
        "La publicación invita a contactar o pagar por fuera de la plataforma. Las operaciones por fuera pierden la protección de compra.",
      source: ["description"],
    };
  }
  const miss = needsDescription(ctx);
  if (miss) return miss;
  return { status: "PASS", evidence: [], explanation: "No se detectaron pedidos de pago o contacto por fuera de la plataforma.", source: ["description"] };
};

// ---------------- E. Patrones ----------------

const PAT_LOW_PRICE_CLUSTER: Rule = (ctx) => {
  const { stats, comparable } = ctx.price;
  if (!stats) return UNK("Requiere una muestra de ofertas comparables, que no está disponible.", ["price_sample"]);
  const thr = ctx.cfg.price.clusterThreshold;
  // Se analiza la muestra cruda (antes de excluir atípicos) para encontrar agrupamientos de precios anómalos.
  const raw = ctx.bundle.priceSamples?.samples.filter((s) => s.itemId !== ctx.bundle.listing.itemId && s.price > 0) ?? [];
  const anomalous = raw.filter((s) => s.price <= stats.median * (1 - thr));
  const sellers = new Set(anomalous.map((s) => s.sellerId ?? s.itemId));
  const ev: Evidence[] = [
    { label: "Otras ofertas ≥40% bajo la mediana", published: String(anomalous.length), source: "price_sample", detail: `${comparable.length} ofertas comparables` },
  ];
  // No se usa el precio de esta publicación (ya se evalúa en PRICE_DEVIATION) para no contarlo dos veces.
  if (sellers.size >= 3) {
    return { status: "FAIL", evidence: ev, explanation: "Tres o más vendedores ofrecen el mismo producto a precios anómalamente bajos: patrón típico de publicaciones replicadas.", source: ["price_sample"] };
  }
  if (sellers.size >= 2) {
    return { status: "WARNING", evidence: ev, explanation: "Hay varias ofertas del mismo producto con precios anómalamente bajos.", source: ["price_sample"] };
  }
  return { status: "PASS", evidence: ev, explanation: "No se observan agrupamientos de precios anómalos.", source: ["price_sample"] };
};

const PAT_SHARED_ERRORS: Rule = () =>
  UNK("Requiere comparar el texto de publicaciones de otros vendedores. La búsqueda de publicaciones no está disponible con el acceso actual a la API.");

const PAT_CATALOG_ANOMALY: Rule = (ctx) => {
  const hasCatalog = ctx.bundle.listing.attributes.some((a) => a.source === "catalog");
  if (!hasCatalog) return NA("La publicación no está asociada a una ficha de catálogo con atributos.");
  const g = gpuGate(ctx);
  if (isOutcome(g)) return g;
  const problems: Evidence[] = [];
  const validSizes = g.model.variants.map((v) => v.sizeGb);
  const validTypes = g.model.variants.map((v) => v.type as string);
  for (const a of ctx.allAttr.memorySize.filter((x) => x.attr.source === "catalog")) {
    const gb = parseMemorySizeGb(a.value);
    if (gb != null && !validSizes.includes(gb)) problems.push({ label: "Memoria (catálogo)", published: a.value, expected: validSizes.map((x) => `${x} GB`).join(" o "), source: "catalog" });
  }
  for (const a of ctx.allAttr.memoryType.filter((x) => x.attr.source === "catalog")) {
    const t = parseMemoryType(a.value);
    if (t && !validTypes.includes(t)) problems.push({ label: "Tipo de memoria (catálogo)", published: a.value, expected: [...new Set(validTypes)].join(" o "), source: "catalog" });
  }
  for (const a of ctx.allAttr.brand.filter((x) => x.attr.source === "catalog")) {
    if (isGenericBrand(a.value)) problems.push({ label: "Marca (catálogo)", published: a.value, expected: "Marca ensambladora", source: "catalog" });
  }
  if (problems.length > 0) {
    return {
      status: "WARNING",
      evidence: problems,
      explanation:
        "La ficha de catálogo compartida contiene datos incompatibles con la ficha oficial. Puede afectar a todas las ofertas asociadas y no necesariamente fue cargada por este vendedor.",
      source: ["catalog"],
    };
  }
  return { status: "PASS", evidence: [], explanation: "La ficha de catálogo no presenta anomalías detectables.", source: ["catalog"] };
};

const PAT_AUTOMATED: Rule = (ctx) => {
  const l = ctx.bundle.listing;
  const s = ctx.bundle.seller;
  if (l.availableQuantity == null || !s) return UNK("Faltan datos de stock o del vendedor.");
  const age = accountAgeDays(s.registrationDate, ctx.now);
  if (age == null) return UNK("No se conoce la antigüedad de la cuenta.", ["seller"]);
  const sales = s.transactionsCompleted ?? 0;
  const ev: Evidence[] = [
    { label: "Stock disponible", published: String(l.availableQuantity), source: "item" },
    { label: "Antigüedad / operaciones", published: `${age} días / ${sales}`, source: "seller" },
  ];
  if (l.availableQuantity >= ctx.cfg.automation.massiveStock && age < ctx.cfg.automation.newAccountDays && sales < 5) {
    return { status: "WARNING", evidence: ev, explanation: "Stock masivo publicado por una cuenta nueva sin ventas: patrón frecuente en cargas automatizadas.", source: ["item", "seller"] };
  }
  return { status: "PASS", evidence: ev, explanation: "No se detectaron indicios de publicación automatizada.", source: ["item", "seller"] };
};

export const RULES: Record<RuleId, Rule> = {
  COH_MEMORY_SIZE,
  COH_BRAND,
  COH_MODEL,
  COH_TECH_OTHER,
  SEL_REPUTATION,
  SEL_CLAIMS,
  SEL_CANCELLATIONS,
  SEL_NEW_ACCOUNT,
  SEL_IDENTITY,
  PRICE_DEVIATION,
  CNT_TITLE_DESC,
  CNT_ACCESSORY_AS_PRODUCT,
  CNT_KEYWORD_STUFFING,
  CNT_CONDITION,
  CNT_OFF_PLATFORM,
  PAT_LOW_PRICE_CLUSTER,
  PAT_SHARED_ERRORS,
  PAT_CATALOG_ANOMALY,
  PAT_AUTOMATED,
};
