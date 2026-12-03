import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { VinculosModule } from '../vinculos/vinculos.module';
import { MedicamentosController } from './medicamentos.controller';
import { MedicamentosService } from './medicamentos.service';

@Module({
  imports: [VinculosModule, AvisosModule],
  controllers: [MedicamentosController],
  providers: [MedicamentosService],
})
export class MedicamentosModule {}
