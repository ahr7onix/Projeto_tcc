import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module';
import { VinculosModule } from '../vinculos/vinculos.module';
import { LembretesController } from './lembretes.controller';
import { LembretesService } from './lembretes.service';

@Module({
  imports: [VinculosModule, AvisosModule],
  controllers: [LembretesController],
  providers: [LembretesService],
})
export class LembretesModule {}
