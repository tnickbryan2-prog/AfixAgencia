// =====================================================================
//  CONFIGURACIÓN · edita solo este archivo
// =====================================================================
window.APP_CONFIG = {
  // Supabase → Project Settings → API
  SUPABASE_URL: "https://vqmwzdowzvttfiiokynf.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZxbXd6ZG93enZ0dGZpaW9reW5mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM4MjUzMDQsImV4cCI6MjEwOTQwMTMwNH0.6dB8uUmNw-hpkLa-yLIF1C66D7Vutwk__ct5-cn2hjA",

  // Nombre que se muestra en la cabecera
  CAMPANA: "Activación Afix PVC · Sodimac",

  // Datos de la política de privacidad (Ley 29733). Los campos vacíos no se muestran.
  PRIVACIDAD: {
    VERSION: "v2-2026-11",                       // cambia si modificas el texto del consentimiento
    RESPONSABLE: "Artecola Perú",                // razón social del titular del banco de datos
    RUC: "",                                     // completar
    DOMICILIO: "",                               // completar
    CONTACTO: "nick.torres@artecola.com.pe",    // correo para pedir acceso, rectificación o eliminación
    CONSERVACION: "por un plazo de 72 meses desde su registro",
    UBICACION_SERVIDORES: "Brasil (São Paulo), a través del proveedor Supabase",
    REGISTRO_RNPDP: "",                          // código de inscripción del banco de datos, cuando lo tengan
  },

  // Premios que se entregan al cliente (desplegable del formulario)
  PREMIOS: [
    "Lapicero",
    "Adhesivo Gris 2 oz",
    "Adhesivo Dorado 2 oz",
    "Adhesivo Azul 2 oz",
  ],

  // Ruleta "Gira y gana": los 6 segmentos de la ruleta física, en sentido horario desde arriba.
  // tipo: lapicero | adhesivo | especial | ninguno. peso: probabilidad relativa (1 = igual que el resto).
  RULETA: [
    { tipo: "especial", titulo: "PREMIO ESPECIAL", detalle: "Un lapicero Afix + adhesivo Afix", estilo: "blanco", peso: 1 },
    { tipo: "lapicero", titulo: "GANASTE", detalle: "Un lapicero Afix", estilo: "morado", peso: 1 },
    { tipo: "ninguno",  titulo: "SIGUE", detalle: "Intentando", estilo: "morado2", peso: 1 },
    { tipo: "lapicero", titulo: "GANASTE", detalle: "Un lapicero Afix", estilo: "blanco", peso: 1 },
    { tipo: "adhesivo", titulo: "GANASTE", detalle: "Un adhesivo Afix", estilo: "lila", peso: 1 },
    { tipo: "lapicero", titulo: "GANASTE", detalle: "Un lapicero Afix", estilo: "morado", peso: 1 },
  ],
  SIN_PREMIO: "Sin premio (sigue intentando)",

  // Relevamiento de precios de competencia (fines de semana)
  PRECIOS: {
    // Marcas a relevar. "Afix" se incluye para comparar contra el precio propio en góndola.
    MARCAS: ["Afix", "Oatey"],
    // Tipos de promoción que se pueden marcar por SKU
    PROMOS: ["2x1", "3x2", "3x1", "% descuento", "Precio especial", "Regalo / combo", "Otra"],
    SKUS: [
      "Pegamento PVC 2 oz azul", "Pegamento PVC 2 oz dorado",
      "Pegamento PVC 4 oz azul", "Pegamento CPVC 4 oz naranja", "Pegamento PVC 4 oz negro", "Pegamento PVC 4 oz dorado",
      "Pegamento PVC 8 oz azul", "Pegamento PVC 8 oz dorado", "Pegamento PVC 8 oz negro", "Pegamento CPVC 8 oz naranja",
      "Pegamento PVC 16 oz azul", "Pegamento PVC 16 oz dorado", "Pegamento PVC 16 oz negro", "Pegamento CPVC 16 oz naranja",
      "Pegamento PVC 32 oz azul", "Pegamento PVC 32 oz dorado", "Pegamento PVC 32 oz negro", "Pegamento CPVC 32 oz naranja",
    ],
  },

  // Análisis tiendas (Afix vs. Oatey en Sodimac)
  VENTAS: {
    EXCLUIR: "cpvc|heavy",       // productos que no entran al comparativo Afix vs. Oatey (el resto debe existir en ambas marcas)
    META_PARTICIPACION: 0.25,   // meta de Afix ÷ Oatey (equivale al 20% anterior de Afix ÷ (Afix + Oatey))
  },

  // Alerta de stock bajo cuando a una promotora le quedan esta cantidad o menos
  STOCK_MINIMO: 5,

  // Promotoras del proyecto (rotan entre tiendas: en el formulario se eligen libremente)
  PROMOTORAS: ["Andrea Apaza", "Cecilia Chipana", "Elizabeth Pizarro", "Elsa Flores", "Maryuri Miranda Merino", "Sheyla Borjas"],
  // Elsa Flores reemplaza a Rosa Rios desde el 25/11/2026 (los registros de Rosa se conservan en el histórico)

  // Tiendas del proyecto y promotora de referencia (solo informativo para reportes;
  // en el formulario tienda y promotora se eligen por separado porque rotan).
  // Si una tienda tiene más de una promotora: promotoras: ["Ana", "Luz"]
  TIENDAS: [
    { tienda: "Sodimac Angamos Primavera (Surquillo)",        promotoras: ["Andrea Apaza"] },
    { tienda: "Sodimac Surquillo (Surquillo)",                promotoras: ["Elizabeth Pizarro"] },
    { tienda: "Sodimac Chacarilla (Santiago de Surco)",       promotoras: ["Elizabeth Pizarro"] },
    { tienda: "Sodimac Atocongo (SJM Open Plaza)",            promotoras: ["Sheyla Borjas"] },
    { tienda: "Sodimac Villa El Salvador",                    promotoras: ["Sheyla Borjas"] },
    { tienda: "Sodimac Ate (La Molina)",                      promotoras: ["Sheyla Borjas"] },
    { tienda: "Sodimac Javier Prado (La Victoria)",           promotoras: ["Elsa Flores"] },
    { tienda: "Sodimac San Miguel",                           promotoras: ["Elsa Flores"] },
    { tienda: "Sodimac Canta Callao (Open Plaza)",            promotoras: ["Cecilia Chipana"] },
    { tienda: "Sodimac Cono Norte (Mega Plaza Independencia)", promotoras: ["Cecilia Chipana"] },
    { tienda: "Sodimac Naranjal (Los Olivos)",                promotoras: ["Cecilia Chipana"] },
    { tienda: "Sodimac Castilla (Piura)",                     promotoras: ["Maryuri Miranda Merino"] },
    { tienda: "Maestro 26 de Octubre (Piura)",                promotoras: ["Maryuri Miranda Merino"] },
  ],
};

// Productos Afix que puede comprar el cliente (mismos SKUs del relevamiento de precios)
window.APP_CONFIG.PRODUCTOS = window.APP_CONFIG.PRECIOS.SKUS;

// Si las credenciales no se han configurado, la app funciona en MODO DEMO
// (los datos se guardan solo en este navegador, útil para probar).
window.APP_CONFIG.DEMO =
  !window.APP_CONFIG.SUPABASE_URL ||
  window.APP_CONFIG.SUPABASE_URL.includes("TU-PROYECTO") ||
  window.APP_CONFIG.SUPABASE_ANON_KEY === "TU-ANON-KEY";
