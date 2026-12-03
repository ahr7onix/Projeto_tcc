import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { VinculosModule } from '../vinculos/vinculos.module';
import { PlanosController } from './planos.controller';
import { PlanosService } from './planos.service';

@Module({
  imports: [VinculosModule, AvisosModule],
  controllers: [PlanosController],
  providers: [PlanosService],
})
export class PlanosModule {}
