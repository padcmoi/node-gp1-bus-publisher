# Contexte : pourquoi cette librairie existe

## La demande (1.0.0-rc.2)

GP1 GED Messenger est le seul chemin vers GP1. Son API reçoit des clés et des valeurs, et des fichiers PDF sous les
catégories d'un namespace, puis les remet à GP1. La 1.0.0-rc.1 publiait sur le bus RabbitMQ de GP1 : elle est hors
sujet, la 1.0.0-rc.2 la remplace entièrement.

La librairie évite d'écrire des tonnes de code dans chaque application. Elle sert à la fois à Parcours PPT et à
plateforme-mail :

- **Parcours PPT** envoie des clés et des valeurs, jamais de PDF : ce que l'IA a lu dans un document (titre de
  propriété, bail, décompte de charges, ...).
- **plateforme-mail** envoie des fichiers, les pièces d'un mail ; il pourra un jour envoyer aussi des clés.

## Ce que la librairie doit permettre à une application

1. **Un système de templates, comme le dossier `envois/` de Parcours PPT** : un fichier par métier (assurance, bail,
   décompte de charges, ...), qui dit à quoi il s'applique, ce qu'il lit, le namespace, la méthode.
2. **Les trois cas** : des clés seules, des fichiers seuls (GED), ou les deux.
3. **Un contrôle optionnel par clé**, une regex ou une fonction, pour ne jamais envoyer une donnée absurde.
4. **Un service de l'application qui fait le pont** : il instancie la librairie et lui injecte ses dépendances (adresse
   et clé de GED Messenger lues dans le `.env`, déclarations, journal). Le reste de l'application ne connaît que ce
   service.

## Règle de version

Chaque changement de la librairie publie la release candidate suivante, `1.0.0-rc.N+1`, jamais une version finale.
