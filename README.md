# SASUKE — V2

Assistant personnel, par la voix (voix d'homme) ou par écrit. Une barre de saisie et un micro : SASUKE comprend seul s'il s'agit d'un ordre, d'une tâche, d'une recherche ou d'une question.

## Deux modes
| | Démonstration (par défaut) | Données réelles |
|---|---|---|
| Contacts | Fictifs | Google Contacts |
| Gmail | Non connecté | Lire, résumer, répondre, envoyer |
| Gemini | Offre gratuite : **données fictives uniquement** | **Projet avec facturation active** |

Les conditions de Google interdisent d'envoyer des informations sensibles, confidentielles ou personnelles à l'offre gratuite de Gemini, qui peut les réutiliser et les faire relire. C'est pourquoi le mode réel exige la facturation.

## Ce que SASUKE sait faire
- « Préviens Karim que j'arrive », « Appelle… », « Écris un e-mail à… »
- « Ai-je des e-mails importants non lus ? », « Réponds-lui que c'est noté »
- « Quelles sont les nouvelles en cybersécurité ? », « Que dit-on sur les réseaux de… ? »
- « Note que je dois envoyer le devis », « Mes tâches ? », « La première est faite »

Il ne programme pas de rappels. Les appels, SMS et WhatsApp s'ouvrent dans l'application du téléphone, où vous lancez vous-même l'appel ou l'envoi. Les e-mails partent par Gmail après votre confirmation. Les tâches restent sur l'appareil.

## Mémoire
L'écran ne garde que les dernières 24 heures. Pour répondre à « rappelle-moi… », une archive reste **sur l'appareil** (non chiffrée) pendant 90 jours au maximum, dans la limite d'environ 400 000 caractères : les plus anciens messages sont retirés en premier. Elle n'est pas synchronisée entre vos appareils. Les passages rappelés sont envoyés à Gemini pour formuler la réponse. « Tout effacer de cet appareil » (roue ⚙) la supprime, avec le code, les tâches et le journal. Le journal « Dernières actions » (destinataires et résultats) n'est pas soumis au délai de 24 heures.

## Règles de sécurité appliquées par le code
- Aucun envoi, appel ni ouverture sans toucher le bouton à l'écran (2 minutes maximum). Un « oui » vocal ne suffit pas.
- Une confirmation affichée n'est jamais remplacée ; le bouton ne s'active qu'après un court délai, et après lecture complète d'un long texte.
- L'adresse réelle du destinataire est affichée en premier ; les caractères invisibles sont retirés.
- SASUKE n'écrit par e-mail qu'à un contact Google ou en réponse à un e-mail reçu, jamais à une adresse inventée.
- Après lecture d'e-mails ou de contacts réels, toute recherche web doit être autorisée à l'écran.
- Le jeton Google reste en mémoire dans le navigateur (environ une heure) : il faut reconnecter Google après ce délai ou après rechargement.
- Pas de reconnaissance faciale, de pistage ni de profilage de personnes (consigne donnée à l'IA).

## Variables Netlify
| Variable | Rôle |
|---|---|
| `GEMINI_API_KEY` | Clé Gemini |
| `TAVILY_API_KEY` | Clé de recherche |
| `JARVIS_ACCESS_CODE` | Code d'accès, au moins 20 caractères (nom conservé de la V1) |
| `GOOGLE_CLIENT_ID` | Mode réel : identifiant client OAuth « Application Web » |
| `GOOGLE_PROPRIETAIRE` | Mode réel : votre adresse Gmail ou Google Workspace |
| `GEMINI_FACTURATION_ACTIVE` | Mode réel : `oui`, **seulement** si la facturation du projet Gemini est active |

Le mode réel ne s'active que si les trois dernières sont renseignées. Le code ne peut pas vérifier la facturation : c'est votre déclaration. Redéployez après chaque changement.

## Activer vos contacts Google et Gmail
**Avant :** remplacez tout code ou clé qui a été collé dans une conversation.

1. **Facturation Gemini.** Dans [Google AI Studio](https://aistudio.google.com/apikey), activez la facturation du projet qui possède votre clé. Ce service est payant à l'usage. Créez une alerte de budget (une alerte prévient, elle ne bloque pas les dépenses).
2. **API.** Dans la [console Google Cloud](https://console.cloud.google.com/), activez **Gmail API** et **People API**.
3. **Écran de consentement** (Google Auth Platform) : public « External », état « Testing », ajoutez votre adresse comme utilisateur test.
4. **Identifiant.** Clients → Create client → Web application. Dans « Authorized JavaScript origins » : l'adresse de votre site, par exemple `https://votre-site.netlify.app`, sans barre finale.
5. Ajoutez les trois variables du mode réel dans Netlify, puis redéployez.
6. Dans SASUKE : roue ⚙ → acceptez → **Connecter Google**. Google affiche un avertissement « application non validée » : c'est attendu pour votre application personnelle. Vérifiez que son nom est bien le vôtre avant de continuer. Les trois autorisations demandées sont : lire les contacts, lire Gmail, envoyer avec Gmail.

## Limites
- Protection du serveur par un code partagé, avec une limite de 20 demandes par minute et par adresse IP. Ce n'est pas un compte utilisateur. Quiconque obtient le code peut consommer vos quotas, donc de l'argent si la facturation est active. Vos données Google restent protégées par votre connexion Google.
- La session avec l'IA dure au plus 10 minutes ; au message suivant, une nouvelle session démarre sans la mémoire de la précédente.
- La recherche « réseaux » porte sur les pages publiques indexées par Tavily, pas sur vos comptes.
- L'IA peut se tromper : relisez toujours la carte de confirmation, surtout le destinataire.

## Développement
    npm install
    npm test
    npm run build
