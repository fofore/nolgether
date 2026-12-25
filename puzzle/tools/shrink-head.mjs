// 11.7MB 머리 → 전화용. node shrink.mjs in.glb out.glb
import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dedup,weld,prune,textureCompress,reorder,quantize,meshopt} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';import sharp from 'sharp';import fs from 'node:fs';
await MeshoptEncoder.ready;await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const d=await io.read(process.argv[2]);
for(const m of d.getRoot().listMaterials())m.setDoubleSided(false);
await d.transform(dedup(),weld(),prune(),
 textureCompress({encoder:sharp,targetFormat:'webp',slots:/baseColor/i,resize:[1024,1024],quality:86}),
 textureCompress({encoder:sharp,targetFormat:'webp',slots:/normal/i,resize:[1024,1024],quality:84}),
 textureCompress({encoder:sharp,targetFormat:'webp',slots:/metallic/i,resize:[512,512],quality:80}),
 meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:14,quantizeNormal:10,quantizeTexcoord:12}));
await io.write(process.argv[3],d);console.log(fs.statSync(process.argv[3]).size);
for(const t of d.getRoot().listTextures())console.log(t.getSize(),t.getImage().length);
for(const m of d.getRoot().listMeshes())for(const p of m.listPrimitives())console.log(p.getAttribute('POSITION').getCount(),p.getIndices().getCount()/3);
