# Run Tolosa : consignes pour Claude

- Échanges et documentation en **français**, **sans exception** : chaque message à l'utilisateur,
  même un court message d'avancement (« je compile… »), et chaque description de commande.
  Ne jamais basculer en anglais, même après un long travail technique ou une reprise de contexte.
- **README, section « Features »** : la mettre à jour à **chaque** nouvelle feature.
  - Une **grosse feature** = une puce de premier niveau, avec son statut
    (✅ fait · 🧪 en test · ⏳ prévu · 💡 idée).
  - Ses **sous-features** = des sous-puces indentées sous elle.
  - Pas de tableau : uniquement des listes à puces imbriquées.
- `docs/ARCHITECTURE.md` décrit l'architecture, le modèle de données et l'algorithme : le tenir à jour.
- Chaque push sur la branche par défaut publie une Release (APK installé via Obtainium).
  Pour un commit qui ne doit **pas** produire de version (doc, travail intermédiaire),
  ajouter `[skip ci]` au message.
- **Livraison sur demande uniquement** (règle du 01/12/2026) : coder et committer librement,
  mais **toujours avec `[skip ci]`**. Aucune nouvelle version (même un patch) n'est publiée
  sans l'accord explicite de l'utilisateur : lui demander avant, il peut préférer grouper
  plusieurs changements dans une même livraison. Pour livrer : lancer le workflow
  « Android APK » sur `main` (workflow_dispatch) une fois l'accord donné.
- **Maquettes** : générer l'image, l'ouvrir pour la vérifier (cette ouverture est visible par
  l'utilisateur et lui sert de maquette), et **ne pas** la renvoyer en plus en fichier :
  sinon il la voit deux fois.
