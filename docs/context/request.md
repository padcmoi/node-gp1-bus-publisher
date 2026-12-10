# Contexte : pourquoi cette librairie existe

## La demande

Parcours PPT envoie à GP1, sur le bus RabbitMQ de GP1, les valeurs que son IA extrait de chaque document. C'est codé
aujourd'hui dans cette application, dans son service NestJS. Le même besoin existe ailleurs : plateforme-mail doit
pouvoir s'en servir aussi, et en fait n'importe quelle application qui a des valeurs à remettre à GP1.

Cette librairie sort cette structure de Parcours PPT pour que chaque application déclare et envoie de la même façon.

## Ce que la librairie doit permettre à une application

1. **Déclarer un métier.** Par exemple « titre de propriété ». Le nom du métier n'est qu'une étiquette : ce qui compte,
   c'est ce qu'on déclare dedans.
2. **Dans cette déclaration, nommer le namespace GP1** vers lequel partent les valeurs, par exemple `folder`, un
   namespace qui existe dans GP1.
3. **Dans cette déclaration, lister les clés GP1 ciblées**, chacune avec sa valeur. Une clé est le nom du champ GP1 que
   la valeur met à jour.
4. **Contrôler une valeur par une regex, en option.** Par exemple, un SIRET doit faire exactement 14 chiffres. Une
   valeur qui ne correspond pas ne part pas comme si elle était valide.
5. **Publier** le résultat sur le bus RabbitMQ de GP1, au format que GP1 lit.

## Le message que GP1 lit

Le `rabbit_bus` de GP1 lit du JSON simple :

```json
{
  "namespace": "folder:PATCH",
  "correlationId": "<uuid>",
  "args": { "pk": 4121, "data": { "<clé gp1>": "<valeur>" }, "files": [] }
}
```

- `namespace` vaut `<namespace>:<MÉTHODE>`.
- `pk` est la clé primaire de l'enregistrement GP1, par exemple le numéro du dossier.
- `data` porte les clés GP1 et leurs valeurs.
- `files` liste les fichiers, vide quand seules des valeurs partent.
- Avec un `replyTo`, le bus de GP1 répond sur cette file.

GP1 n'a pas encore de consommateur pour ces namespaces. Le format est celui que lit son bus, pour qu'il puisse les lire
le jour où ce consommateur sera écrit.

## L'implémentation de référence : Parcours PPT

`parcoursppt.2`, `apps/nestjs/src/gp1-bus/` :

| Fichier               | Rôle                                                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `envoi-gp1.ts`        | Le type de la déclaration : `namespace`, `methode`, et `cles(lu)`, qui rend chaque clé GP1 avec sa valeur                                                                       |
| `envois/*.envoi.ts`   | Une déclaration par type de document lu par l'IA (titre de propriété, Kbis, bail, décompte de charges, diagnostics…)                                                            |
| `gp1-bus.service.ts`  | Construit le message à partir de la déclaration et écarte les clés que l'IA n'a pas lues, pour qu'une mise à jour ne vide jamais un champ GP1                                   |
| `gp1-bus.publieur.ts` | La connexion RabbitMQ : adresse du serveur et file données par la configuration de l'application, la file vérifiée et jamais déclarée, publication puis confirmation du serveur |

Exemple de déclaration, tel qu'écrit dans Parcours PPT :

```ts
export const envoiTitrePropriete = {
  typeReel: "acte",
  champ: "acte",
  namespace: "folder",
  methode: "PATCH",
  cles: (acte) => ({
    address: acte.adresse,
    zip_code: acte.cp,
    city: acte.ville,
    area: acte.surface,
  }),
} satisfies EnvoiGp1<"acte">;
```

Ce qui est propre à Parcours PPT reste dans Parcours PPT : `typeReel` et `champ` (la forme de ses lectures) et les types
de lecture de `@gestionpratique/gestlok-rental-domain`. La librairie ne connaît aucun métier. Elle connaît la
déclaration (namespace, méthode, clés, valeurs, regex facultative) et le bus.

## Les applications qui l'utiliseront

- **Parcours PPT** : elle remplace sa structure `gp1-bus`.
- **plateforme-mail** : elle envoie à GP1 de la même façon.

## Règle

La librairie ne lit jamais `process.env`. L'application lit sa configuration (adresse du serveur RabbitMQ, file) et la
passe à la librairie en valeurs simples.
