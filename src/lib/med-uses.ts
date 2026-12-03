import { normalize } from "./text";

/**
 * Para qué se usa cada principio activo, en una o dos frases de lenguaje llano. Información
 * general para la página de cada medicamento (y para Google): sin dosis ni indicaciones
 * personales. La clave es el principio activo normalizado (sin acentos, minúsculas).
 */
const USES: Record<string, string> = {
  metotrexato:
    "Se usa para controlar la artritis reumatoide, la psoriasis y otras enfermedades autoinmunes. En dosis más altas, también en algunos tipos de cáncer.",
  "acido folico":
    "Es la vitamina B9. Se indica para prevenir o tratar su deficiencia y, junto al metotrexato, para reducir sus efectos secundarios.",
  hidroxicloroquina:
    "Es un antipalúdico que se usa como tratamiento de fondo del lupus y de la artritis reumatoide.",
  leflunomida:
    "Es un medicamento modificador de la enfermedad que se usa en la artritis reumatoide y en la artritis psoriásica.",
  sulfasalazina:
    "Es un antiinflamatorio que se usa en la artritis reumatoide y en enfermedades inflamatorias del intestino, como la colitis ulcerosa.",
  prednisona:
    "Es un corticoide que reduce la inflamación. Se usa en enfermedades reumáticas, alergias graves, asma y muchas otras condiciones.",
  metformina:
    "Es el tratamiento inicial más común de la diabetes tipo 2: baja la glucosa en sangre.",
  "insulina glargina":
    "Es una insulina de acción prolongada (basal) para personas con diabetes tipo 1 o tipo 2.",
  glibenclamida:
    "Es un medicamento para la diabetes tipo 2 que estimula al páncreas a liberar insulina.",
  glimepirida:
    "Es un medicamento para la diabetes tipo 2 que estimula al páncreas a liberar insulina.",
  losartan:
    "Es un antihipertensivo (ARA II): controla la presión arterial y ayuda a proteger el riñón en personas con diabetes.",
  irbesartan:
    "Es un antihipertensivo de la misma familia que el losartán (ARA II): controla la presión arterial.",
  amlodipino:
    "Es un antihipertensivo (bloqueador de los canales de calcio) que se usa para la presión alta y la angina de pecho.",
  enalapril:
    "Es un antihipertensivo (IECA) que se usa para la presión alta y la insuficiencia cardíaca.",
  atenolol:
    "Es un betabloqueador que se usa para la presión alta, la angina de pecho y algunas arritmias.",
  furosemida:
    "Es un diurético que elimina el exceso de líquido. Se usa en la insuficiencia cardíaca, en los edemas y en la presión alta.",
  levotiroxina: "Es la hormona tiroidea que reemplaza la que falta en el hipotiroidismo.",
  warfarina:
    "Es un anticoagulante oral que previene coágulos, por ejemplo en la fibrilación auricular o después de una trombosis. Requiere controles de INR.",
  clopidogrel:
    "Es un antiagregante plaquetario que previene infartos y derrames cerebrales, sobre todo después de un stent o de un evento cardiovascular.",
  atorvastatina:
    "Es una estatina: baja el colesterol LDL («malo») y reduce el riesgo de infarto y de derrame cerebral.",
  rosuvastatina:
    "Es una estatina: baja el colesterol LDL («malo») y reduce el riesgo de infarto y de derrame cerebral.",
  gabapentina:
    "Se usa para el dolor neuropático (por ejemplo, por diabetes o por herpes zóster) y para algunos tipos de epilepsia.",
  omeprazol: "Reduce el ácido del estómago. Se usa en la gastritis, la úlcera y el reflujo.",
};

/** Para qué se usa un principio activo, o null si todavía no tiene texto. */
export function medicationUse(activeIngredient: string): string | null {
  return USES[normalize(activeIngredient)] ?? null;
}

/** Principios activos con texto (para el test que revisa que el catálogo esté cubierto). */
export const MED_USE_KEYS = Object.keys(USES);
