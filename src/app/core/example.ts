/** An invented partner, for someone who wants to see what happens before they have a sample at hand: French names, its own date and phone formats, a result code. */
export const EXAMPLE = `curl -X POST https://api.kilima-energie.example/v1/paiement -H 'Content-Type: application/json' -d '{
  "transaction": {
    "reference_externe": "KE-20261222-0042",
    "montant": "1500.00",
    "devise": "XAF",
    "date_operation": "22/12/2026 10:15:00"
  },
  "client": {
    "numero_compteur": "5550001112",
    "telephone": "+235660000001",
    "nom": "Jane Doe"
  },
  "canal": "MOBILE"
}'

{
  "code_retour": "00",
  "libelle_retour": "Paiement accepté",
  "numero_recu": "RC-99120",
  "jeton": "4412-8890-1123"
}`;
