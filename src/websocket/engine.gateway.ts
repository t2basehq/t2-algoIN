import {
    WebSocketGateway,
    WebSocketServer,
    SubscribeMessage,
    ConnectedSocket,
    MessageBody
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
    cors: {
        origin: '*', // For development. Should restrict in production.
        credentials: true
    },
    namespace: '/engine',
})
export class EngineGateway {
    @WebSocketServer()
    server!: Server;

    private readonly logger = new Logger(EngineGateway.name);

    /**
     * Client requests to join a specific session's room 
     * in order to receive targeted logs and events.
     */
    @SubscribeMessage('join_session')
    handleJoinSession(
        @ConnectedSocket() client: Socket,
        @MessageBody() sessionId: string
    ) {
        if (!sessionId) {
            client.emit('error', { message: 'sessionId is required to join' });
            return;
        }
        
        const roomName = `session:${sessionId}`;
        client.join(roomName);
        this.logger.log(`Client ${client.id} joined room ${roomName}`);
        
        client.emit('joined_session', { sessionId, message: `Successfully joined ${roomName}` });
    }

    /**
     * Broadcast an event to a specific session room
     */
    broadcastToSession(sessionId: string, event: string, payload: any) {
        this.server.to(`session:${sessionId}`).emit(event, payload);
    }

    /**
     * Broadcast an event to all connected clients in this namespace
     */
    broadcastToAll(event: string, payload: any) {
        this.server.emit(event, payload);
    }
}
