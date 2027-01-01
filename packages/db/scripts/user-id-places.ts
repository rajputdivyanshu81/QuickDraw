/**
 * Every column that could hold the id of a person. move-user-ids.ts uses this list, and user-id-places.test.ts fails
 * when schema.prisma has a column that is not in it.
 *
 * You added a column and the test sent you here? Say what our code writes into it:
 *   person  a relation to User. The database changes it together with the id of the person.
 *   plain   the whole value is a user id, but there is no relation
 *   inside  our code writes user ids somewhere in the value, for example in JSON
 *   sealed  our code writes user ids into it and encrypts it. The script waits until the table is empty.
 *   words   people type it. An id in there is only text, so it is counted and left alone.
 *   other   never a user id. When the script finds one there, it stops.
 */
export type Holds = 'person' | 'plain' | 'inside' | 'sealed' | 'words' | 'other';

export const PLACES: Record<string, Holds> = {
    'User.id': 'person',
    // Our servers write USER_ID@clerk.com when the login token has no address
    'User.email': 'inside',
    'User.password': 'other',
    'User.name': 'words',
    'User.photo': 'other',

    'Payment.txnId': 'other',
    'Payment.status': 'other',
    'Payment.userId': 'person',

    // Old boards have a name that somebody typed
    'Room.slug': 'words',
    'Room.adminId': 'person',
    'Room.document': 'words',
    'Room.problemId': 'other',
    'Room.shareKey': 'other',
    'Room.title': 'words',

    'RoomMember.userId': 'person',

    'RoomInvite.id': 'other',
    'RoomInvite.tokenHash': 'other',
    'RoomInvite.createdById': 'person',

    // Both hold the question and numbers, see SetupSchema and CluesUsedSchema. The question is typed by people.
    'Interview.setup': 'words',
    'Interview.cluesUsed': 'other',
    'Interview.title': 'words',
    'Interview.candidateEmail': 'words',
    'Interview.candidateNotes': 'words',
    'Interview.timeZone': 'other',
    'Interview.reminderBatch': 'other',
    'Interview.oldReminders': 'other',
    'Interview.remindersSent': 'other',

    'EmailUse.userId': 'person',

    'EmailTask.id': 'other',
    // An email on its way. It says who sent the invitation, see EmailTask in http-backend/src/email-tasks.ts.
    'EmailTask.body': 'sealed',
    'BlockedEmail.hash': 'other',
    'BlockedEmail.reason': 'other',

    'InterviewQuestion.ownerId': 'person',
    'InterviewQuestion.content': 'words',

    'Team.name': 'words',
    'TeamMember.userId': 'person',

    'TeamInvite.id': 'other',
    'TeamInvite.tokenHash': 'other',
    'TeamInvite.email': 'words',
    'TeamInvite.createdById': 'person',

    'Candidate.name': 'words',
    'Candidate.email': 'words',
    'Candidate.position': 'words',
    'Candidate.notes': 'words',
    'Candidate.decidedById': 'person',

    'InterviewNote.authorId': 'person',
    'InterviewNote.body': 'words',

    'InterviewReview.authorId': 'person',
    // Numbers from people. From the AI also a comment and a piece of the candidate's own work.
    'InterviewReview.scores': 'words',
    'InterviewReview.summary': 'words',

    'DsaProgress.userId': 'person',
    'DsaProgress.problemId': 'other',
    'DsaProgress.language': 'other',

    'DsaSubmission.id': 'other',
    'DsaSubmission.userId': 'person',
    'DsaSubmission.problemId': 'other',
    'DsaSubmission.language': 'other',
    'DsaSubmission.code': 'words',

    'DsaDay.userId': 'person',

    // The code that people write together. Its cursors have names, but those are never saved.
    'CodeDocument.state': 'words',

    // A drawing. The browser puts no id of a person into one, but it can hold any text.
    'Chat.message': 'words',
    'Chat.userId': 'person',
    'Chat.shapeId': 'other',

    'RoomMessage.message': 'words',
    'RoomMessage.userId': 'person',

    'RoomCall.id': 'other',
    'CallRecording.callId': 'other',
    'CallRecording.sessionId': 'other',
    'CallRecording.filename': 'other',

    'VoiceCall.id': 'other',
    'VoiceCall.userId': 'person'
};
