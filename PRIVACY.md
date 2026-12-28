# Données personnelles

- **Sans compte** : TDMD n'envoie rien. La progression reste sur le PC (stockage local de l'application).
- **Vérification des mises à jour** : au démarrage, TDMD télécharge le fichier `latest.json` des releases GitHub de ce dépôt. Aucune donnée personnelle n'est envoyée.
- **Mode guilde (facultatif)** : si le joueur crée un compte dans l'onglet Guilde, TDMD envoie à la base Supabase de la guilde son e-mail (pour la connexion), son pseudo, sa progression et une sauvegarde de sa progression pour la retrouver sur un autre PC. Chaque joueur ne peut lire et modifier que sa propre sauvegarde. Le classement de la guilde est visible par les membres validés.
- **Arrêter ou supprimer** : se déconnecter de l'onglet Guilde arrête tout envoi. Pour supprimer le compte, ouvrir une issue sur ce dépôt.
- **Liens externes** : les liens vers des sites de guides s'ouvrent dans le navigateur du joueur.
