// Lo storico delle partite finite: un solo Durable Object per tutto il sito, con una voce per partita
// (nomi, punti, mani centrate, classifica, data). Le stanze ci scrivono quando una partita finisce; la pagina
// "Storico" lo legge. Le partite annullate non entrano.
import { DurableObject } from 'cloudflare:workers';

const PREFIX = 'g:';

export class History extends DurableObject {
   /** Aggiunge una partita. La chiave ordina per data, così l'elenco esce già dal più recente. */
   async add(record) {
      const key = `${PREFIX}${String(record.endedAt).padStart(15, '0')}:${record.id}`;
      await this.ctx.storage.put(key, record);
   }

   /** Le ultime partite, dalla più recente. */
   async list(limit = 100) {
      const found = await this.ctx.storage.list({ prefix: PREFIX, reverse: true, limit });
      return [...found.values()];
   }
}
