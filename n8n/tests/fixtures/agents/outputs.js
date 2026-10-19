// Synthetic agent D (strategy) and agent E (writing) outputs for the agents fixture context.
const strategy = () => ({
  positioning:{text:"OliveSoft a déjà migré des pipelines ETL vers une architecture ELT cloud avec contrôles qualité.",sourceIds:["kb:p13-etl-to-cloud-elt-migration-en-v1"]},
  valuePoints:[
    {text:"Une équipe qui a réduit de 30 % les coûts d'exploitation data sur un projet comparable.",sourceIds:["kb:p13-etl-to-cloud-elt-migration-en-v1"]},
    {text:"Une plateforme cloud outillée avec infrastructure versionnée et contrôles qualité.",sourceIds:["kb:stk-02-data-platform-and-cloud-en-v1"]},
    {text:"Une orchestration Airflow déjà éprouvée en production.",sourceIds:["kb:p13-etl-to-cloud-elt-migration-en-v1"]},
  ],
  context:[{text:"La Métropole veut moderniser sa plateforme de données et migrer ses flux vers le cloud d'ici 2027.",sourceIds:["src-1"]}],
  pillars:[
    {text:"Ingestion et modèles ELT avec dbt et tests automatisés.",sourceIds:["kb:p13-etl-to-cloud-elt-migration-en-v1"]},
    {text:"Entrepôt cloud avec infrastructure versionnée.",sourceIds:["kb:stk-02-data-platform-and-cloud-en-v1"]},
    {text:"Gouvernance et modèle de sécurité définis dès la conception.",sourceIds:["kb:c19-architecte-integration-fr-v1"]},
  ],
  method:[{text:"Cadrer le périmètre et les critères d'acceptation",sourceIds:[]},{text:"Construire les pipelines par lots successifs",sourceIds:[]},{text:"Recetter avec les équipes métier",sourceIds:[]}],
  phases:[{text:"Cadrage et architecture cible",sourceIds:[]},{text:"Migration des flux prioritaires",sourceIds:[]},{text:"Transfert et accompagnement",sourceIds:[]}],
  responses:[
    {requirementId:"req-1",text:"Architecture ELT cloud déjà livrée avec contrôles qualité des données.",sourceIds:["kb:p13-etl-to-cloud-elt-migration-en-v1"]},
    {requirementId:"req-2",text:"Orchestration Airflow des modèles dbt, testée en production.",sourceIds:["kb:p13-etl-to-cloud-elt-migration-en-v1"]},
    {requirementId:"req-3",text:"Modèle de sécurité défini sur un programme couvrant 8 pays.",sourceIds:["kb:c19-architecte-integration-fr-v1"]},
  ],
  team:[
    {sourceId:"kb:c08-ingenieur-senior-data-platform-snowflake-fr-v1",text:"Julien Marchetti, ingénieur data platform senior, 10 ans d'entrepôts cloud."},
    {sourceId:"kb:c19-architecte-integration-fr-v1",text:"Amira Ben Youssef, architecte intégration, gouvernance des données."},
  ],
  references:[{sourceId:"kb:p13-etl-to-cloud-elt-migration-en-v1",text:"Migration ETL vers ELT cloud : coûts data en baisse de 30 %."}],
  risks:[
    {risk:"Dépendances entre flux mal documentées",likelihood:"medium",impact:"high",mitigation:"Cartographie des flux dès le cadrage",owner:"shared"},
    {risk:"Disponibilité des équipes métier",likelihood:"medium",impact:"medium",mitigation:"Calendrier de recette validé en amont",owner:"client"},
  ],
  nextSteps:[{text:"Valider avec la Métropole le périmètre des flux prioritaires.",sourceIds:[]}],
  openQuestions:["Le mode hors ligne doit-il couvrir la consultation ou aussi la saisie ?"],
});
const writing = () => ({
  coverTitle:"Modernisation de la plateforme de données cloud",
  coverSubtitle:"Proposition technique et méthodologique",
  slides:{
    executive:{title:"Une migration ELT déjà réussie, appliquée à vos flux",items:[
      "OliveSoft a déjà migré des pipelines ETL vers une architecture ELT cloud avec contrôles qualité.",
      "Coûts d'exploitation data réduits de 30 % sur un projet comparable.",
      "Infrastructure versionnée et contrôles qualité intégrés.",
      "Orchestration Airflow éprouvée en production."]},
    context:{title:"Votre objectif : une plateforme de données cloud d'ici 2027",items:["La Métropole veut moderniser sa plateforme de données et migrer ses flux vers le cloud d'ici 2027."]},
    solution:{title:"Trois briques pour une plateforme fiable",items:["Ingestion et modèles ELT avec dbt et tests automatisés.","Entrepôt cloud avec infrastructure versionnée.","Gouvernance et sécurité définies dès la conception."]},
    methodology:{title:"Une démarche en trois étapes",items:["Cadrer le périmètre et l'acceptation","Construire les pipelines par lots","Recetter avec les équipes métier"]},
    timeline:{title:"Un calendrier en trois phases à confirmer",items:["Cadrage et architecture cible","Migration des flux prioritaires","Transfert et accompagnement"]},
    responses:{title:"Nos réponses à vos exigences",items:[
      {label:"Architecture cloud et ingestion",response:"Architecture ELT cloud livrée, avec contrôles qualité."},
      {label:"Orchestration des pipelines",response:"Orchestration Airflow des modèles dbt en production."},
      {label:"Gouvernance et sécurité",response:"Modèle de sécurité défini sur un programme de 8 pays."},
      {label:"Mode hors ligne",response:"Périmètre à préciser avec la Métropole."}]},
    team:{title:"Une équipe expérimentée sur ces sujets",items:["Julien Marchetti, ingénieur data platform senior, 10 ans d'entrepôts cloud.","Amira Ben Youssef, architecte intégration, gouvernance des données."]},
    references:{title:"Un résultat mesuré sur un projet comparable",items:["Migration ETL vers ELT cloud : coûts data en baisse de 30 %."]},
    risks:{title:"Des risques identifiés et maîtrisés",items:[
      {risk:"Dépendances entre flux mal documentées",mitigation:"Cartographie des flux dès le cadrage"},
      {risk:"Disponibilité des équipes métier",mitigation:"Calendrier de recette validé en amont"}]},
    closing:{title:"Prochaine étape : valider le périmètre ensemble",items:["Valider avec la Métropole le périmètre des flux prioritaires."]},
  },
  notes:{executive:"Insister sur le projet P13 et la baisse de 30 % des coûts data."},
});
module.exports = {strategy, writing};
