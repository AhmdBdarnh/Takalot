const mongoose = require('mongoose');

const techrequestSchema = new mongoose.Schema({
    requestID: {
        type: String,
        required: true
    },
    technicalID: {
        type: String,
        required: true
    }
});
techrequestSchema.index({technicalID:1,requestID:1},{unique:true});
const techRequestModel = mongoose.model('TechRequest', techrequestSchema);
module.exports = techRequestModel;
