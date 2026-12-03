// Client ID OAuth del progetto Google "Bilancio" (non è un segreto: identifica l'app presso Google).
declare const __GOOGLE_API_KEY__: string;
// Chiave per la finestra "scegli un file" di Google (Picker): arriva al build da un segreto del repository, non è nel codice.
export const GOOGLE_API_KEY: string = typeof __GOOGLE_API_KEY__ === 'string' ? __GOOGLE_API_KEY__ : '';
// Numero del progetto Google Cloud (è la prima parte del Client ID).
export const GOOGLE_APP_ID = '636685062835';
export const GOOGLE_CLIENT_ID = '636685062835-7t85fvbd0jjilfio8ef6kbqicidujflk.apps.googleusercontent.com';
