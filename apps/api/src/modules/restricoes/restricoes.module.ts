import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { VinculosModule } from '../vinculos/vinculos.module';
import { RestricoesController } from './restricoes.controller';
import { RestricoesService } from './restricoes.service';

@Module({
  imports: [VinculosModule, AvisosModule],
  controllers: [RestricoesController],
  providers: [RestricoesService],
})
export class RestricoesModule {}
