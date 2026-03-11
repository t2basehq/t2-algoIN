import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    MessageBody,
    ConnectedSocket,
    OnGatewayConnection,
    OnGatewayDisconnect
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({ namespace: '/automation', cors: true })
export class AutomationLifecycleGateway implements OnGatewayConnection, OnGatewayDisconnect {
    @WebSocketServer()
    server: Server;

    private readonly logger = new Logger(AutomationLifecycleGateway.name);

    handleConnection(client: Socket) {
        this.logger.debug(`Client connected to /automation: ${client.id}`);
    }

    handleDisconnect(client: Socket) {
        this.logger.debug(`Client disconnected from /automation: ${client.id}`);
    }

    @SubscribeMessage('subscribe_symbol')
    handleSubscribeSymbol(
        @MessageBody() data: { symbol_id: string },
        @ConnectedSocket() client: Socket
    ) {
        if (!data || !data.symbol_id) {
            return { status: 'error', message: 'symbol_id is required' };
        }

        const roomName = `symbol:${data.symbol_id}`;
        client.join(roomName);
        this.logger.debug(`Client ${client.id} subscribed to room: ${roomName}`);

        return { status: 'subscribed', symbol_id: data.symbol_id };
    }

    @SubscribeMessage('subscribe_session')
    handleSubscribeSession(
        @MessageBody() data: { session_id: string },
        @ConnectedSocket() client: Socket
    ) {
        if (!data || !data.session_id) {
            return { status: 'error', message: 'session_id is required' };
        }

        const roomName = `session:${data.session_id}`;
        client.join(roomName);
        this.logger.debug(`Client ${client.id} subscribed to room: ${roomName}`);

        return { status: 'subscribed', session_id: data.session_id };
    }
}
