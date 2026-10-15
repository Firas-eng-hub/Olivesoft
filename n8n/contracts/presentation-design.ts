import type {CompanyProfile, SlideContent, SourceReference} from './proposals';

export type SlideFamily = 'cover'|'executive'|'context'|'solution'|'architecture'|'methodology'|'timeline'|'deliverables'|'benefits'|'risk'|'governance'|'reference'|'divider'|'closing'|'appendix';
export interface DesignFrame {x:number; y:number; w:number; h:number}
export interface BrandOverride {
 role:'bidder'; profileId:string; status:'provisional';
 colors?:Partial<Record<'navy.deep'|'navy.royal'|'teal.primary'|'mint.secondary'|'paper'|'white'|'ink'|'gray.muted',string>>;
 fonts?:{heading?:string; body?:string};
}
export interface CorporateTemplate {
 schemaVersion:1; id:string; version:string; name:string; provisionalBrand:boolean;
 approval:{status:'provisional'; note:string};
 format:{id:'16:9'; width:number; height:number; unit:'inch'};
 tokens:{
  colors:Record<string,string>; fonts:{heading:string; body:string; fallbacks:string[]; maxFamilies:number};
  type:Record<string,number|number[]>; spacing:{margin:number; gutter:number; baseline:number; padding:number};
  frames:Record<string,DesignFrame>; surfaces:Record<'light'|'dark',Record<'background'|'foreground'|'secondary'|'card',string>>;
  contrast:{normal:number; large:number}; density:Record<string,number|string>;
  logo:{fit:'contain'; preserveAspectRatio:true; clearSpace:number; minimumWidth:number; minimumHeight:number; recolor:false; crop:false; stretch:false; roles:string[]; variants:{light:'on-light'; dark:'on-dark'}; unapproved:string};
  motif:{kind:string; layouts:string[]; region:DesignFrame; gradient:string[]; maxAnchors:1; behindText:false; shadow:'none'};
  chrome:Record<string,string|boolean>; diagrams:Record<string,string|boolean>; charts:Record<string,string|string[]|boolean>;
 };
 layouts:Array<{id:string; family:SlideFamily; composition:string; surface:'light'|'dark'; bodyRange:[number,number]; slots:DesignFrame[];
  columns?:string[]; columnsFr?:string[]; diagram?:{editable:true; maxEdges:number; conceptualLabel:string};
  timeline?:{requireStatus:true; statuses:string[]}; chart?:{editable:true; types:string[]; zeroBaseline:true; maxPoints:number}; reference?:{permissionRequired:true}}>;
}
export type SlideStructure =
 | {type:'diagram'; conceptual:boolean; edges:Array<{from:number; to:number}>}
 | {type:'timeline'; statuses:Array<'estimated'|'committed'|'undated'>}
 | {type:'table'}
 | {type:'chart'; chartType:'bar'; unit:string; points:Array<{bodyIndex:number; value:number; sourceIds:string[]}>}
 | {type:'reference'; permissionConfirmed:true};
export interface DesignSlideContent extends SlideContent {structure?:SlideStructure; evidence?:Array<{bodyIndex:number; sourceIds:string[]; [key:string]:unknown}>}
export interface LogoChoice {
 role:'bidder'|'client'; profileId:string; assetId:string; variant:'on-light'|'on-dark';
 approvedForUse:true; contentSha256:string; width:number; height:number;
}
export interface PresentationDesignInput {
 schemaVersion:1; template:{id:string; version:string};
 proposal:{id:string; title:string; clientName:string; bidderName:string; language:'en'|'fr'};
 profiles:{bidder:CompanyProfile; client:CompanyProfile}; bidderBrand?:BrandOverride;
 logos?:Partial<Record<'bidder'|'client',Partial<Record<'on-light'|'on-dark',LogoChoice>>>>;
 slides:DesignSlideContent[]; sources:SourceReference[];
}
export interface DesignElement {
 id:string; kind:'text'|'table'|'chart'|'shape'|'connector'|'decoration'; frame?:DesignFrame;
 editable:true; [key:string]:unknown;
}
export interface SlideSpecification {
 schemaVersion:1; id:string; index:number; layoutId:string; family:SlideFamily; surface:'light'|'dark'; background:string;
 content:DesignSlideContent; elements:DesignElement[]; logos:Array<{role:string; profileId:string; assetId:string; sourceId:string; variant:string; rights:string; contentSha256:string; frame:DesignFrame; fit:'contain'; recolor:false; crop:false}>;
 bodyBindings:number[]; warnings:string[];
 checks:{contentPreserved:true; sourceReferencesPreserved:true; bounds:'specification-only'; contrast:'token-pairs-passed'; textOverflow:'not-rendered'; fontFallback:'not-rendered'; visualQA:'not-performed'};
}
export interface PresentationSpecification {
 schemaVersion:1; proposalId:string; template:{id:string; version:string}; format:CorporateTemplate['format'];
 provisionalBrand:true; bidderProfileId:string; clientProfileId:string; brandOverride:BrandOverride|null;
 tokens:CorporateTemplate['tokens']; sources:SourceReference[]; slides:SlideSpecification[]; warnings:string[];
 status:'design_spec_ready'; visualQA:'not-performed';
}
