/**
 * Integrante (barbero) como modelo de solo lectura del catálogo `persons`
 * del sistema (role = BARBERO y vigente). No hay tabla propia: se reutiliza
 * el maestro compartido para no duplicar datos.
 */
export type Integrante = {
  id: string; // persons.id
  displayName: string;
};
