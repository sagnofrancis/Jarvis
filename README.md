# J.A.R.V.I.S — V1.1 (démonstration)

> **Données fictives uniquement.** L'offre gratuite de Gemini peut utiliser votre voix et les échanges pour améliorer les produits Google, avec relecture humaine possible. Ne dites aucun nom réel ni information confidentielle.

## Ce que fait la V1
- Conversation vocale en français (Gemini 3.8 Live) et tableau de bord installable.
- Contacts fictifs ; préparation d'un appel, SMS, WhatsApp ou e-mail.
- Rien ne s'ouvre sans toucher **Confirmer et ouvrir** (expire après 2 minutes). Un « oui » vocal ne suffit pas.
- Ensuite, vous lancez vous-même l'appel ou l'envoi dans l'application ouverte.
- Tâches et journal enregistrés dans ce navigateur seulement, sans synchronisation.
- **Mode local** sans compte ni IA : `appelle Karim`, `sms à Karim : Bonjour`, `whatsapp à Karim : Bonjour`, `email à Karim : Bonjour`, `tâche : préparer la démo`.

Pas encore inclus : Supabase, Gmail, Agenda, Notion, GitHub, vrais contacts.

## Nouveautés de la V1.1
- Noyau animé qui réagit au son réel, illustrations originales et résultats en cartes. Les animations s'arrêtent si l'appareil demande de les réduire.
- Recherche par la voix ou par écrit : `recherche …`, `actu …`, `réseaux …`. En écrit, le code d'accès et la clé Tavily suffisent.
- `réseaux` cherche les **pages publiques indexées** par Tavily sur LinkedIn, X, Facebook, Instagram, TikTok, YouTube et Reddit. Ce n'est ni exhaustif, ni en temps réel, ni un accès à vos comptes ou à du contenu privé.
- La recherche vise les sujets, entreprises et l'actualité. Pas de reconnaissance faciale ni de pistage de personnes. Le refus de profiler un particulier repose sur une consigne donnée à l'IA ; en mode écrit, aucun filtre ne l'impose : c'est la règle d'usage.
- Tavily reçoit les requêtes, et leurs résultats sont transmis à Gemini en mode vocal. N'y mettez rien de personnel ou confidentiel.
- La recherche Google intégrée à Gemini n'est pas utilisée : ses conditions la réservent via l'API au service payant.

## Installation
### 1. Clé Gemini (gratuite)
Sur https://aistudio.google.com/apikey, créez une clé dans un projet **sans facturation**. Ne la mettez jamais dans le code, GitHub ou une conversation.

### 1 bis. Clé Tavily
Sur https://app.tavily.com, créez une clé. La documentation indique 1 000 crédits gratuits par mois, sans carte bancaire ; une recherche simple coûte 1 crédit. Consultez leurs conditions avant usage. Pour la V1.1, ajoutez la variable `TAVILY_API_KEY` dans Netlify.

### 2. GitHub
Le code est dans ce dépôt. Aucune clé ne doit y être ajoutée.

### 3. Netlify
1. Reliez ce dépôt à votre projet Netlify (nouveau projet par import, ou liaison d'un projet existant dans ses réglages de déploiement continu), sur la branche `main`. Les réglages de construction sont lus dans `netlify.toml`. Le glisser-déposer du seul dossier `public` ne suffit pas.
2. Vérifiez les variables d'environnement du projet :
   - `GEMINI_API_KEY` : votre clé Gemini ;
   - `TAVILY_API_KEY` : votre clé Tavily ;
   - `JARVIS_ACCESS_CODE` : un code aléatoire d'au moins 20 caractères.
3. Lancez un déploiement.

### 4. Installer sur les appareils
- Android (Chrome) : menu, puis « Installer l'application » ou « Ajouter à l'écran d'accueil ».
- iPhone (Safari) : Partager, puis « Sur l'écran d'accueil ».
- Ordinateur (Chrome ou Edge) : icône d'installation dans la barre d'adresse.

## Recette (à faire sur chaque appareil)
1. Mode local : `sms à Karim : Bonjour`. La carte apparaît ; testez **Annuler**.
2. Cochez l'engagement, saisissez le code, touchez **Parler** et autorisez le micro.
3. Dites : « Prépare un WhatsApp à Karim Test : la démo est prête. »
4. Dites « oui » : rien ne doit s'ouvrir.
5. Dites : « Appelle Awa. » Il doit demander laquelle.
6. Vérifiez que le bouton ouvre la bonne application. Les numéros sont fictifs : **ne lancez pas l'envoi ni l'appel**.

7. Écrivez `recherche tendances cybersécurité`, puis `réseaux intelligence artificielle en Afrique` ; ouvrez une source.
8. Par la voix : « Cherche l'actualité sur la cybersécurité et résume-la. » Comparez le résumé aux sources.

## Dépannage
| Message ou symptôme | À vérifier |
|---|---|
| Serveur non configuré | Les trois variables, la longueur du code, puis redéployer |
| Code d'accès incorrect | Le code saisi |
| Impossible de créer le jeton | La clé et les journaux de la fonction `token` dans Netlify |
| La session se ferme | Quota gratuit, disponibilité du modèle, connexion ; relever le message affiché |
| Pas de micro | Autorisation du navigateur et adresse en HTTPS. Sur iPhone, essayer aussi dans Safari |

## Limites et sécurité
- La clé reste sur le serveur ; le navigateur reçoit un jeton à usage unique (fonction en préversion chez Google), valable 10 minutes. La session vocale est donc courte et sans reprise automatique : touchez à nouveau **Parler**.
- Accès protégé par un code partagé, **sans comptes utilisateurs ni limitation des tentatives**. Choisissez un code long, ne le partagez pas. Une vraie connexion (Supabase) est à ajouter avant toute donnée réelle.
- Le micro se coupe quand l'application passe en arrière-plan. Pas de mot de réveil.
- L'ouverture des liens dépend des applications installées sur l'appareil.
- Avant les données réelles : offre adaptée (par exemple payante), authentification et revue de sécurité.

## Développement
    npm install
    npm test
    npm run build
Pour tester la fonction en local : `npx netlify-cli dev`.
