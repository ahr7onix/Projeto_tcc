import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { VinculosModule } from '../vinculos/vinculos.module';
import { AntropometriaController } from './antropometria.controller';
import { AntropometriaService } from './antropometria.service';

@Module({
  imports: [VinculosModule, AvisosModule],
  controllers: [AntropometriaController],
  providers: [AntropometriaService],
})
export class AntropometriaModule {}
