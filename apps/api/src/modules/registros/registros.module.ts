import { Module } from '@nestjs/common';
import { AlimentosModule } from '../alimentos/alimentos.module';
import { MensagensModule } from '../mensagens/mensagens.module';
import { PushModule } from '../push/push.module';
import { VinculosModule } from '../vinculos/vinculos.module';
import { RegistrosController } from './registros.controller';
import { RegistrosService } from './registros.service';

@Module({
  imports: [AlimentosModule, MensagensModule, PushModule, VinculosModule],
  controllers: [RegistrosController],
  providers: [RegistrosService],
})
export class RegistrosModule {}
