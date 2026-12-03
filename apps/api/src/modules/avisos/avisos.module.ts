import { Module } from '@nestjs/common';
import { MensagensModule } from '../mensagens/mensagens.module';
import { PushModule } from '../push/push.module';
import { AvisosService } from './avisos.service';

@Module({
  imports: [MensagensModule, PushModule],
  providers: [AvisosService],
  exports: [AvisosService],
})
export class AvisosModule {}
